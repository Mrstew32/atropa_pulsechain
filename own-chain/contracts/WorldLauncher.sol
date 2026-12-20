// SPDX-License-Identifier: MIT
// NET-NEW contract (ours). It is NOT part of the dev's repo and changes none of the dev's contracts.
//
// The World launcher. One call to launch() builds one template World: Maria's WORLD, VITUS, WAR, H2O and GWAT with the
// seven numbered fixes in own-chain/world-fixes. These are the same five contracts that world-launch.html builds in five
// transactions, from the same bytes, so they get the template's code fingerprints and WorldHub accepts them.
//
//  - Who owns what: the wallet that calls launch() ends up as an owner of WORLD, WAR and GWAT, exactly as if it had sent the
//    five deploys itself. The launcher adds the caller as an owner of each one, then takes itself off. VITUS stays owned
//    by WORLD and H2O by WAR, as in Maria's code. The origin mints in Maria's constructors go to tx.origin, the wallet that
//    sent the transaction, as on the page.
//  - The template code: the contracts are too big to sit inside this one (24,576 bytes of code at most), so the launcher
//    keeps them in four code stores it makes itself: WORLD, WAR, and GWAT in two halves. Anyone can load a part with
//    put(), and only the exact template bytes are taken: each part is checked against its keccak256 below. A part can be
//    loaded only once. After all four, nothing in the launcher can change.
//  - Hubs: launching does not connect the World to anything. Its owner connects it from their own wallet with
//    WorldHub.connectWorld, so the hub records them as the builder.
//  - The launcher has no owner and no switches. It holds no tokens and keeps no ownership of anything it builds.
//
// Gas, measured on a local copy of mainnet: 16.7M for launch() (PulseChain's block holds 45M; the page's five transactions
// take 17.65M), and 2.9M to 4.6M for each of the four put() calls, once (14.5M in all), plus 1.0M to deploy the launcher.
pragma solidity ^0.8.21;

interface ILaunchedOwned {
    function owner(address who) external view returns (bool);
    function addOwner(address newOwner) external;
    function renounceOwnership(address toRemove) external;
}
interface ILaunchedWorld is ILaunchedOwned { function Genesis() external; function Vitus() external view returns (address); }
interface ILaunchedWar is ILaunchedOwned { function Genesis() external; function Water() external view returns (address); }

contract WorldLauncher {
    // Maria's live game on PulseChain: every World built here plays in it.
    address public constant CHEON = 0x3d23084cA3F40465553797b5138CFC456E61FB5D;
    address public constant META  = 0xE77Bdae31b2219e032178d88504Cc0170a5b9B97;
    address public constant MAP   = 0xD3a7A95012Edd46Ea115c693B74c5e524b3DdA75;

    // The template's creation code, in four parts (solc 0.8.21, optimizer 200 runs, shanghai; own-chain/world-fixes).
    uint8 public constant PART_WORLD  = 0;    // WORLD,                 20,869 bytes
    uint8 public constant PART_WAR    = 1;    // WAR,                   18,377 bytes
    uint8 public constant PART_GWAT_A = 2;    // GWAT, first 13,052 bytes
    uint8 public constant PART_GWAT_B = 3;    // GWAT, last 13,052 bytes (26,104 in all)
    uint8 public constant PARTS = 4;
    bytes32 public constant WORLD_CODE  = 0x70bc8bed65026326381c1912d9602351138364324dc16565c0465bc883b9cd1f;
    bytes32 public constant WAR_CODE    = 0xaee077055764492f4e342355d9471e72f72931a2cb1ffcd4d4fcaa3a8637470a;
    bytes32 public constant GWAT_A_CODE = 0x579907fad759e16d728d999f0bef18a2f6beaf2a186e1ce57805fed8715c45e7;
    bytes32 public constant GWAT_B_CODE = 0x8f8cdc7aa9c23ca35f62ff9075be519518c66d0fca2dd42c765cc959f6c2b062;
    bytes32 public constant GWAT_CODE   = 0x4945d32888dee2779b09263e57ff96a5ba00face27c6edee37a6aa8c5de1be6d; // both halves

    struct Launch { address world; address vitus; address war; address water; address gwat; address by; uint64 at; }

    address[4] public store;                          // the code store of each part, once loaded
    Launch[] private _launches;
    mapping(address world => uint256) public idPlusOne;

    event Loaded(uint8 indexed part, address store);
    event WorldLaunched(uint256 indexed id, address indexed by, address world, address vitus, address war, address water, address gwat);

    error NoSuchPart(uint8 part);
    error AlreadyLoaded(uint8 part, address store);
    error NotTheTemplate(uint8 part, bytes32 got, bytes32 want);
    error NotLoaded(uint8 part);
    error BuildFailed();
    error HandOverFailed(address what);

    /// The keccak256 a part must have.
    function partCode(uint8 part) public pure returns (bytes32) {
        if (part == PART_WORLD) return WORLD_CODE;
        if (part == PART_WAR) return WAR_CODE;
        if (part == PART_GWAT_A) return GWAT_A_CODE;
        if (part == PART_GWAT_B) return GWAT_B_CODE;
        revert NoSuchPart(part);
    }

    /// Load one part of the template code. Anyone can, once per part, and only the exact template bytes are taken.
    function put(uint8 part, bytes calldata code) external returns (address at) {
        bytes32 want = partCode(part);
        if (store[part] != address(0)) revert AlreadyLoaded(part, store[part]);
        bytes32 got = keccak256(code);
        if (got != want) revert NotTheTemplate(part, got, want);
        // The store's code is a 0x00 (STOP, so calling it does nothing) followed by the part.
        // Its creation code: PUSH2 size, DUP1, PUSH1 10, RETURNDATASIZE, CODECOPY, RETURNDATASIZE, RETURN, then the code.
        bytes memory init = abi.encodePacked(hex"61", uint16(code.length + 1), hex"80600a3d393df3", hex"00", code);
        assembly { at := create(0, add(init, 0x20), mload(init)) }
        if (at == address(0)) revert BuildFailed();
        store[part] = at;
        emit Loaded(part, at);
    }

    /// True once all four parts are loaded.
    function ready() public view returns (bool) {
        for (uint8 i = 0; i < PARTS; i++) if (store[i] == address(0)) return false;
        return true;
    }

    /// Build one template World. The caller ends up owning WORLD, WAR and GWAT; the launcher keeps nothing.
    function launch() external returns (uint256 id) {
        for (uint8 i = 0; i < PARTS; i++) if (store[i] == address(0)) revert NotLoaded(i);

        address world = _build(abi.encodePacked(_code(PART_WORLD), abi.encode(CHEON, META, MAP)));
        ILaunchedWorld(world).Genesis();                                   // builds VITUS
        address war = _build(abi.encodePacked(_code(PART_WAR), abi.encode(world)));
        ILaunchedWar(war).Genesis();                                       // builds H2O
        address gwat = _build(abi.encodePacked(_code(PART_GWAT_A), _code(PART_GWAT_B), abi.encode(war)));

        _handOver(world);
        _handOver(war);
        _handOver(gwat);

        address vitus = ILaunchedWorld(world).Vitus();
        address water = ILaunchedWar(war).Water();
        id = _launches.length;
        _launches.push(Launch(world, vitus, war, water, gwat, msg.sender, uint64(block.timestamp)));
        idPlusOne[world] = id + 1;
        emit WorldLaunched(id, msg.sender, world, vitus, war, water, gwat);
    }

    function count() external view returns (uint256) { return _launches.length; }

    function launchAt(uint256 id) external view returns (address world, address vitus, address war, address water, address gwat, address by, uint64 at) {
        Launch storage l = _launches[id];
        return (l.world, l.vitus, l.war, l.water, l.gwat, l.by, l.at);
    }

    // The caller becomes an owner, then the launcher takes itself off.
    function _handOver(address what) internal {
        ILaunchedOwned(what).addOwner(msg.sender);
        ILaunchedOwned(what).renounceOwnership(address(this));
        if (!ILaunchedOwned(what).owner(msg.sender) || ILaunchedOwned(what).owner(address(this))) revert HandOverFailed(what);
    }

    // A part's code, read back from its store (skipping the leading 0x00).
    function _code(uint8 part) internal view returns (bytes memory code) {
        address s = store[part];
        uint256 size = s.code.length - 1;
        code = new bytes(size);
        assembly { extcodecopy(s, add(code, 0x20), 1, size) }
    }

    // Deploy creation code with its constructor arguments; a constructor's revert is passed on as it is.
    function _build(bytes memory init) internal returns (address at) {
        assembly {
            at := create(0, add(init, 0x20), mload(init))
            if iszero(at) {
                returndatacopy(0, 0, returndatasize())
                revert(0, returndatasize())
            }
        }
    }
}
