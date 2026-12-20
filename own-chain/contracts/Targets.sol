// SPDX-License-Identifier: MIT
// NET-NEW contract (ours). It is NOT part of the dev's repo and changes none of the dev's contracts.
//
// Targets: goals a World's builder posts for players, with a prize the builder stocks.
// A target names a World on a WorldHub, a room on Maria's map, a square at some distance from the room's own square, and
// optionally a Charge to reach. A player wins it, in one transaction from their own wallet, by
//   1. (if the target has a Charge) playing a move in the room (Maria's CHEON.Su) whose Charge is at least the target's, and
//   2. landing a claim on the target's square in the builder's World (World.Code: the square's height must grow).
// Reach: World.Code refuses a square farther from the room's own square than the reach (Yeo) its META.Beat rolls. Maria's
// live META divides the other way from her source: Yeo = Iota / Chao (own-chain/worlds/probe_reach.out.txt, by call
// trace), where Iota is below the player's Yuan of the room's token (CHOA.Yuan: wallet + 10 x LAU + 40 x YUE) and Chao is
// the player's Charge in the Phobos room, below the Fomalhaute on their LAU. So the room's token on your YUE widens your
// reach, and Fomalhaute narrows it. A World claim also needs some Fornax on the player's LAU, some Tethys and some of the
// Phobos (Zurich) room's token in their Yuan: Beat works the range out in Phobos from all three, and with none of any one
// of them it divides by zero (own-chain/worlds/rehearse_targets.out.txt).
// Charge: Maria's Charge is b^e mod m with m = the Fomalhaute on the player's LAU, so it never reaches that balance: a
// Charge of N Fomalhaute can only be reached by a player holding more than N on their LAU. The room needs Eris (b) and the
// player the room's token on their LAU (e). Distance and Charge pull opposite ways, which is the point of asking for both.
// The builder may also ask for a minimum Yuan of one token to enter.
// Anyone can re-roll (CHO.React is public), so in practice a target goes to whoever holds the right mix and tries first.
// The prize is held here until the target ends: nobody can take it early, the builder takes back what is left after.
// Each wallet wins a target once. No owner, no switches, no fees.
pragma solidity ^0.8.21;

interface ITargetsHub {
    function count() external view returns (uint256);
    function worldAt(uint256 id) external view returns (address);
    function Cheon() external view returns (address);
    function Meta() external view returns (address);
    function Map() external view returns (address);
}
interface ITargetsWorld {
    function owner(address who) external view returns (bool);
    function Bun(int256 Latitude, int256 Longitude, address Caude) external view returns (uint256);
    function Code(int256 Latitude, int256 Longitude, address Cause) external;
}
interface ITargetsCheon { function Su(address Qing) external returns (uint256 Charge, uint256 Hypobar, uint256 Epibar); }
interface ITargetsMap { function GetQing(uint256 Waat) external view returns (address); function Map() external view returns (address); }
interface ITargetsMeridians { function Compliment(uint256 Waat) external view returns (int256, int256); }
interface ITargetsQing { function Waat() external view returns (uint256); }
interface ITargetsMeta { function Ring() external view returns (address); }
interface ITargetsRing { function Pang() external view returns (address); }
interface ITargetsPang { function Zi() external view returns (address); }
interface ITargetsZi { function Choa() external view returns (address); }
interface ITargetsChoa { function Yuan(address Currency) external view returns (uint256); }
interface ITargetsWatch { function record(address room) external returns (uint256); }
interface ITargetsToken {
    function balanceOf(address who) external view returns (uint256);
    function transfer(address to, uint256 value) external returns (bool);
    function transferFrom(address from, address to, uint256 value) external returns (bool);
}

contract Targets {
    uint256 public constant MIN_BLOCKS = 360;          // a target runs at least about an hour (10 second blocks)
    uint256 public constant MAX_BLOCKS = 3_153_600;    // and at most about a year
    uint256 public constant MAX_WINNERS = 1000;
    int256  public constant MAX_OFFSET = 1000;          // a target square is at most this far from the room's own square

    ITargetsHub public immutable Hub;
    address public immutable Cheon;
    address public immutable Map;
    address public immutable Choa;                     // Maria's CHOA, for Yuan
    address public immutable Watch;                    // RoomWatch: each win records the room (address(0): none)

    struct Target {
        address world; address room; address by; address prize;
        uint256 perWinner; uint256 minCharge; address yuanToken; uint256 minYuan;
        int256 lat; int256 lon;                        // the target's square
        uint256 reach;                                 // its distance from the room's own square (the larger of the two offsets)
        uint32 winners; uint32 won; uint64 posted; uint64 endsAt; bool closed;
    }
    Target[] private _targets;
    mapping(uint256 => mapping(address => bool)) public wonBy;

    event Posted(uint256 indexed id, address indexed world, address indexed room, address by);   // getTarget(id) has the rest
    event Hit(uint256 indexed id, address indexed winner, uint256 charge, uint32 won);
    event Closed(uint256 indexed id, uint256 returned);

    error ChargeTooLow(uint256 charge, uint256 needed);
    error YuanTooLow(uint256 yuan, uint256 needed);

    constructor(address hub, address watch) {
        Hub = ITargetsHub(hub);
        Cheon = Hub.Cheon(); Map = Hub.Map(); Watch = watch;
        Choa = ITargetsZi(ITargetsPang(ITargetsRing(ITargetsMeta(Hub.Meta()).Ring()).Pang()).Zi()).Choa();
    }

    /// What a builder posts. yuanToken/minYuan: an optional Yuan to enter (both or neither).
    struct Post {
        uint256 worldId; address room; int256 dLat; int256 dLon; uint256 minCharge; address prize; uint256 perWinner;
        uint32 winners; uint256 blocks; address yuanToken; uint256 minYuan;
    }

    /// A World's owner posts a target in one of Maria's map rooms and stocks the prize: perWinner x winners of `prize`
    /// (approve this contract first). It runs for `blocks` blocks.
    function post(Post calldata q) external returns (uint256 id) {
        require(q.worldId < Hub.count(), "no such World on the hub");
        address world = Hub.worldAt(q.worldId);
        require(ITargetsWorld(world).owner(msg.sender), "only the World's owner posts targets in it");
        require(q.room.code.length > 0, "not a room on Maria's map");
        uint256 waat = ITargetsQing(q.room).Waat();
        require(ITargetsMap(Map).GetQing(waat) == q.room, "not a room on Maria's map");
        require(q.dLat >= -MAX_OFFSET && q.dLat <= MAX_OFFSET && q.dLon >= -MAX_OFFSET && q.dLon <= MAX_OFFSET, "the square must be within 1000 of the room's own square");
        require(q.dLat != 0 || q.dLon != 0 || q.minCharge > 0, "a target needs a distance from the room's square, a Charge to reach, or both");
        require(q.prize != address(0) && q.perWinner > 0, "name a prize token and an amount per winner");
        require(q.winners > 0 && q.winners <= MAX_WINNERS, "winners: 1 to 1000");
        require(q.blocks >= MIN_BLOCKS && q.blocks <= MAX_BLOCKS, "run it 360 to 3,153,600 blocks");
        require((q.yuanToken == address(0)) == (q.minYuan == 0), "a Yuan to enter needs both its token and its amount");
        _pull(q.prize, q.perWinner * q.winners);
        id = _targets.length;
        Target storage t = _targets.push();
        (int256 lat, int256 lon) = ITargetsMeridians(ITargetsMap(Map).Map()).Compliment(waat);
        t.lat = lat + q.dLat; t.lon = lon + q.dLon;
        t.reach = uint256(_abs(q.dLat) > _abs(q.dLon) ? _abs(q.dLat) : _abs(q.dLon));
        t.world = world; t.room = q.room; t.by = msg.sender; t.prize = q.prize; t.perWinner = q.perWinner;
        t.minCharge = q.minCharge; t.yuanToken = q.yuanToken; t.minYuan = q.minYuan; t.winners = q.winners;
        t.posted = uint64(block.number); t.endsAt = uint64(block.number + q.blocks);
        emit Posted(id, world, q.room, msg.sender);
    }

    function _abs(int256 x) private pure returns (int256) { return x < 0 ? -x : x; }

    function _pull(address prize, uint256 total) private {
        uint256 before = ITargetsToken(prize).balanceOf(address(this));
        require(ITargetsToken(prize).transferFrom(msg.sender, address(this), total), "the prize did not come in: approve it first");
        require(ITargetsToken(prize).balanceOf(address(this)) - before == total, "the prize token takes a fee on transfer: not supported");
    }

    /// Try to win target `id`: your move in the room must reach the target's Charge (if it has one), and your claim on the
    /// target's square must land in the builder's World. Anything short reverts, so a miss costs only gas; check first
    /// with a free call.
    function hit(uint256 id) external returns (uint256 charge) {
        require(msg.sender == tx.origin, "play from your own wallet: Maria's game reads the wallet that sends");
        require(id < _targets.length, "no such target");
        Target storage t = _targets[id];
        require(!t.closed && block.number <= t.endsAt, "this target has ended");
        require(t.won < t.winners, "every prize of this target is taken");
        require(!wonBy[id][msg.sender], "you already won this target");
        if (t.minYuan > 0) {
            uint256 y = ITargetsChoa(Choa).Yuan(t.yuanToken);
            if (y < t.minYuan) revert YuanTooLow(y, t.minYuan);
        }
        if (t.minCharge > 0) {
            (charge, , ) = ITargetsCheon(Cheon).Su(t.room);
            if (charge < t.minCharge) revert ChargeTooLow(charge, t.minCharge);
        }
        uint256 height = ITargetsWorld(t.world).Bun(t.lat, t.lon, t.room);
        ITargetsWorld(t.world).Code(t.lat, t.lon, t.room);
        require(ITargetsWorld(t.world).Bun(t.lat, t.lon, t.room) > height, "your claim did not land in the World this block (Charge 0)");
        if (Watch != address(0)) ITargetsWatch(Watch).record(t.room);
        wonBy[id][msg.sender] = true;
        t.won++;
        require(ITargetsToken(t.prize).transfer(msg.sender, t.perWinner), "the prize did not go out");
        emit Hit(id, msg.sender, charge, t.won);
    }

    /// After a target ends, its builder takes back the prizes nobody won.
    function close(uint256 id) external returns (uint256 left) {
        require(id < _targets.length, "no such target");
        Target storage t = _targets[id];
        require(msg.sender == t.by, "only the target's builder closes it");
        require(block.number > t.endsAt, "it has not ended yet");
        require(!t.closed, "already closed");
        t.closed = true;
        left = t.perWinner * (t.winners - t.won);
        if (left > 0) require(ITargetsToken(t.prize).transfer(t.by, left), "the prize did not go back");
        emit Closed(id, left);
    }

    function count() external view returns (uint256) { return _targets.length; }
    function getTarget(uint256 id) external view returns (Target memory) { require(id < _targets.length, "no such target"); return _targets[id]; }
}
