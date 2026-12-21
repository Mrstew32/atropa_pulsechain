// SPDX-License-Identifier: MIT
// NET-NEW contract (ours). It is NOT part of the dev's repo and changes none of the dev's contracts.
//
// The hub that connects Worlds. Anyone can launch their own World from our template (Maria's World, VITUS, WAR, H2O and
// GWAT with the seven numbered fixes in own-chain/world-fixes). Connecting it here is optional:
//  - Only a World's owner can connect it, and only an untouched template World: the hub compares the code fingerprint of
//    all five contracts with the World it was started from, checks they are wired to each other, and checks the World
//    plays in the same game (Maria's live CHEON, META and MAP).
//  - Connecting is for good. There is no way to leave, so nobody can connect, collect the traffic and leave when losing.
//  - The hub has no owner and no switches. It holds no tokens.
// What a connected World gets: it is listed with every other one, players can claim a square in every connected World in
// one transaction (claimEverywhere), and a market's HubDeeds lets its players put that World's squares on duels.
pragma solidity ^0.8.21;

interface IHubTemplateWorld {
    function owner(address who) external view returns (bool);
    function Vitus() external view returns (address);
    function Cheon() external view returns (address);
    function Meta() external view returns (address);
    function Map() external view returns (address);
    function Bun(int256 Latitude, int256 Longitude, address Caude) external view returns (uint256);
    function Code(int256 Latitude, int256 Longitude, address Cause) external;
}
interface IHubTemplateVitus { function World() external view returns (address); }
interface IHubTemplateWar { function World() external view returns (address); function Water() external view returns (address); }
interface IHubTemplateWater { function War() external view returns (address); }
interface IHubTemplateGwat { function War() external view returns (address); }

contract WorldHub {
    uint256 public constant MAX_CLAIMS = 8;          // Worlds per claimEverywhere call (each claim is about 2.7M gas)
    uint8   public constant REFUSED = 0;             // claimEverywhere results, per World
    uint8   public constant NO_GAIN = 1;             // World.Code ran but the square did not take the claim
    uint8   public constant CLAIMED = 2;             // the square's height (Bun) grew: the claim took

    address public immutable Cheon;                  // the game every connected World plays in
    address public immutable Meta;
    address public immutable Map;
    bytes32 public immutable WorldCode;              // code fingerprints of the template
    bytes32 public immutable VitusCode;
    bytes32 public immutable WarCode;
    bytes32 public immutable WaterCode;
    bytes32 public immutable GwatCode;

    struct Realm { address world; address war; address gwat; address by; uint64 joined; string name; }
    Realm[] private _worlds;
    mapping(address => uint256) public idPlusOne;    // World address => its id + 1 (0: not connected)

    event WorldConnected(uint256 indexed id, address indexed world, address indexed by, string name);
    event ClaimedEverywhere(address indexed player, int256 lat, int256 lon, address room, uint256[] ids, uint8[] results);

    /// Started from the launcher's own template World, which becomes World 0. The deployer must own it.
    constructor(address world, address war, address gwat, string memory name) {
        IHubTemplateWorld w = IHubTemplateWorld(world);
        address vitus = w.Vitus(); address water = IHubTemplateWar(war).Water();
        require(vitus != address(0) && water != address(0), "finish the World first: both Genesis steps");
        WorldCode = world.codehash; VitusCode = vitus.codehash; WarCode = war.codehash; WaterCode = water.codehash; GwatCode = gwat.codehash;
        Cheon = w.Cheon(); Meta = w.Meta(); Map = w.Map();
        _connect(world, war, gwat, name);
    }

    /// Connects a World, for good. Only its owner, only an untouched template World.
    function connectWorld(address world, address war, address gwat, string calldata name) external returns (uint256 id) {
        return _connect(world, war, gwat, name);
    }

    function _connect(address world, address war, address gwat, string memory name) internal returns (uint256 id) {
        string memory r = whyNot(world, war, gwat, msg.sender);
        require(bytes(r).length == 0, r);
        require(bytes(name).length > 0 && bytes(name).length <= 40, "give the World a name of 1 to 40 bytes");
        id = _worlds.length;
        _worlds.push(Realm(world, war, gwat, msg.sender, uint64(block.number), name));
        idPlusOne[world] = id + 1;
        emit WorldConnected(id, world, msg.sender, name);
    }

    /// Why `who` can't connect this World now ("" if they can). The pages ask this before sending.
    function whyNot(address world, address war, address gwat, address who) public view returns (string memory) {
        if (idPlusOne[world] != 0) return "this World is already connected";
        if (world.codehash != WorldCode) return "WORLD is not the untouched template";
        if (war.codehash != WarCode) return "WAR is not the untouched template";
        if (gwat.codehash != GwatCode) return "GWAT is not the untouched template";
        IHubTemplateWorld w = IHubTemplateWorld(world);
        if (!w.owner(who)) return "only the World's owner can connect it";
        address vitus = w.Vitus();
        if (vitus == address(0) || vitus.codehash != VitusCode || IHubTemplateVitus(vitus).World() != world) return "the World's VITUS is missing or not its own";
        if (IHubTemplateWar(war).World() != world) return "WAR is not wired to this World";
        address water = IHubTemplateWar(war).Water();
        if (water == address(0) || water.codehash != WaterCode || IHubTemplateWater(water).War() != war) return "WAR's H2O is missing or not its own";
        if (IHubTemplateGwat(gwat).War() != war) return "GWAT is not wired to this WAR";
        if (w.Cheon() != Cheon || w.Meta() != Meta || w.Map() != Map) return "the World plays in a different game";
        return "";
    }

    function count() external view returns (uint256) { return _worlds.length; }
    function worldAt(uint256 id) external view returns (address) { return _worlds[id].world; }
    function realm(uint256 id) external view returns (address world, address war, address gwat, address by, uint64 joined, string memory name) {
        Realm storage r = _worlds[id]; return (r.world, r.war, r.gwat, r.by, r.joined, r.name);
    }

    /// The square's height (Bun) in every connected World, in id order.
    function bunAll(int256 lat, int256 lon, address room) external view returns (uint256[] memory buns) {
        buns = new uint256[](_worlds.length);
        for (uint256 i = 0; i < _worlds.length; i++) buns[i] = IHubTemplateWorld(_worlds[i].world).Bun(lat, lon, room);
    }

    /// Claims the square in each listed World, from the player's own wallet (World.Code runs the player's own move).
    /// A World that refuses on this block is skipped; the others still claim.
    function claimEverywhere(int256 lat, int256 lon, address room, uint256[] calldata ids) external returns (uint8[] memory results) {
        require(msg.sender == tx.origin, "claim from your own wallet");
        require(ids.length > 0 && ids.length <= MAX_CLAIMS, "pick 1 to 8 Worlds");
        results = new uint8[](ids.length);
        for (uint256 i = 0; i < ids.length; i++) {
            require(ids[i] < _worlds.length, "no such World on the hub");
            for (uint256 j = 0; j < i; j++) require(ids[j] != ids[i], "a World is listed twice");
            IHubTemplateWorld w = IHubTemplateWorld(_worlds[ids[i]].world);
            uint256 before = w.Bun(lat, lon, room);
            uint256 g = gasleft();
            try w.Code(lat, lon, room) { results[i] = w.Bun(lat, lon, room) > before ? CLAIMED : NO_GAIN; }
            catch { require(gasleft() > g / 4, "not enough gas for every World: send more gas"); results[i] = REFUSED; }
            // Out of gas k calls deep inside a World leaves about k/64 behind (EIP-150: each level keeps back 1/64). 1/32 was not
            // enough: at a wallet's estimate one World was once skipped that way. 1/4 covers up to 16 levels and reverts the whole
            // claim, so a wallet's gas estimate (the least gas that does not revert) always covers every World.
        }
        emit ClaimedEverywhere(msg.sender, lat, lon, room, ids, results);
    }
}
