// SPDX-License-Identifier: MIT
// NET-NEW contract (ours). It is NOT part of the dev's repo and changes none of the dev's contracts, nor DuelGate.
//
// Land you win in a duel. One LandDeeds per market: it reads that market's DuelGate and claims land in that market's room.
//  - A square can be put on a duel before the opponent matches the stake, so both players see what they are fighting for.
//  - A square nobody holds can be put on a duel by the player who started it. A held square can be put on a duel only by
//    its holder, and only on a duel the holder is in: nobody can put someone else's square on a duel. A challenger who
//    wants a held square starts a duel naming the holder, and the holder puts the square on it before joining.
//  - A square is on one duel at a time. When that duel is over (settled or refunded), the square is free for the next.
//  - After the duel is settled, the deed goes to the winner. Anyone can record that (resolve), and putting the square
//    on its next duel records it too. The winner's claim records it and, in the same transaction, claims the square on
//    World (World.Code, which runs the winner's own CHEON.Su), so the win also shows on World and earns VITUS.
//  - A refunded duel decides nothing (status 3, void).
// The duel's money is not touched here: the escrow and DuelGate pay exactly as before.
pragma solidity ^0.8.21;

interface IGate {
    struct Duel { address a; address b; address token; uint256 stake; uint256 tradeA; uint256 tradeB; uint256 lockA; uint256 pay; address lauA; address lauB; uint8 state; address winner; }
    function duels(uint256 duelId) external view returns (Duel memory);
    function Room() external view returns (address);
}
interface IWorld { function Code(int256 Latitude, int256 Longitude, address Cause) external; }
interface IWar { function World() external view returns (address); }
interface IGwat { function War() external view returns (address); }

contract LandDeeds {
    uint8 constant STAKED_BY_A = 1;         // DuelGate state before the opponent matches the stake
    uint8 constant SETTLED = 4;             // DuelGate state for a paid-out duel
    uint8 constant REFUNDED = 5;            // DuelGate state for a duel whose stakes went back
    uint8 public constant WAITING = 1;      // land statuses
    uint8 public constant DECIDED = 2;
    uint8 public constant VOID = 3;

    IGate public immutable Gate;
    IWorld public immutable World;
    address public immutable War;           // where the page finds this world's WAR and GWAT; checked against World below
    address public immutable Gwat;
    address public immutable Room;          // the market's room: duels are played and land is claimed here

    struct Stake { int256 lat; int256 lon; address holderThen; uint8 status; }   // status: 0 none, 1 waiting, 2 decided, 3 void
    mapping(uint256 => Stake) public onDuel;
    mapping(int256 => mapping(int256 => address)) public holder;
    mapping(int256 => mapping(int256 => uint256)) public decided;   // how many duels have decided each square
    mapping(int256 => mapping(int256 => uint256)) public activeDuel; // the duel a square is on now (0: none)
    mapping(uint256 => bool) public worldClaimed;

    event LandStaked(uint256 indexed duelId, int256 lat, int256 lon, address holderThen);
    event DeedDecided(uint256 indexed duelId, int256 lat, int256 lon, address indexed from, address indexed to);
    event DeedVoid(uint256 indexed duelId, address holderThen, address holderNow);
    event WorldClaimed(uint256 indexed duelId, address indexed winner, bool ok);

    constructor(address gate, address world, address war, address gwat, address room) {
        require(IWar(war).World() == world && IGwat(gwat).War() == war, "WAR and GWAT are not wired to this World");
        require(room != address(0) && IGate(gate).Room() == room, "land is claimed in the gate's own room");
        Gate = IGate(gate); World = IWorld(world); War = war; Gwat = gwat; Room = room;
    }

    /// Puts a square on a duel, before the opponent matches the stake. An unheld square: the player who started the duel.
    /// A held square: its holder, on a duel they are in.
    function stakeLand(uint256 duelId, int256 lat, int256 lon) external {
        IGate.Duel memory d = Gate.duels(duelId);
        require(d.state == STAKED_BY_A, "land can only be added before the opponent matches the stake");
        require(onDuel[duelId].status == 0, "this duel already has land on it");
        uint256 prior = activeDuel[lat][lon];
        if (prior != 0) require(_resolve(prior), "that square is on another duel that is still being played");
        address h = holder[lat][lon];
        if (h == address(0)) require(msg.sender == d.a, "only the player who started the duel puts an unheld square on it");
        else require(msg.sender == h && (h == d.a || h == d.b), "only the square's holder puts it on a duel, and only one they are in");
        onDuel[duelId] = Stake(lat, lon, h, WAITING);
        activeDuel[lat][lon] = duelId;
        emit LandStaked(duelId, lat, lon, h);
    }

    /// Records the outcome of a land duel that is over: a settled duel gives the deed to its winner, a refunded one is
    /// void. Anyone can call it. Returns false while the duel is still being played.
    function resolve(uint256 duelId) external returns (bool) {
        require(onDuel[duelId].status == WAITING, "no land waiting on this duel");
        return _resolve(duelId);
    }

    /// After the duel is settled, the winner takes the deed and claims the square on World, from their own wallet.
    function claim(uint256 duelId) external {
        Stake storage s = onDuel[duelId];
        require(s.status == WAITING || s.status == DECIDED, "no land waiting on this duel");
        IGate.Duel memory d = Gate.duels(duelId);
        require(d.state == SETTLED, "the duel is not settled");
        require(msg.sender == d.winner && tx.origin == d.winner, "only the winner, from their own wallet");
        if (s.status == WAITING) _resolve(duelId);
        if (s.status != DECIDED) return;                                   // void: the deed did not move
        require(!worldClaimed[duelId], "already claimed");
        require(holder[s.lat][s.lon] == d.winner, "the square has changed hands since");
        worldClaimed[duelId] = true;
        bool ok; uint256 g = gasleft();
        try World.Code(s.lat, s.lon, Room) { ok = true; }
        catch { require(gasleft() > g / 4, "not enough gas for the World claim: send more gas"); ok = false; }   // refused this block: the deed still moves
        // The check above: each call level keeps back 1/64 of its gas (EIP-150), so a claim that ran out of gas k calls deep inside
        // World leaves about k/64 behind. World nests several calls, so 1/32 was not enough (a wallet's estimate once skipped a World
        // claim that way); 1/4 covers up to 16 levels. That reverts the whole call, so a wallet's gas estimate (the least gas that does
        // not revert) always covers the World claim, and a low gas limit can never spend the winner's one World claim.
        emit WorldClaimed(duelId, d.winner, ok);
    }

    /// True if this player is defending the square on this duel: they held it when it went on the duel and still do.
    /// The gate reads it when the relay accepts the duel (home turf).
    function defends(uint256 duelId, address player) external view returns (bool) {
        Stake storage s = onDuel[duelId];
        return player != address(0) && s.status == WAITING && s.holderThen == player && holder[s.lat][s.lon] == player;
    }

    function _resolve(uint256 duelId) internal returns (bool) {
        Stake storage s = onDuel[duelId];
        if (s.status != WAITING) return true;
        IGate.Duel memory d = Gate.duels(duelId);
        if (d.state != SETTLED && d.state != REFUNDED) return false;
        if (activeDuel[s.lat][s.lon] == duelId) activeDuel[s.lat][s.lon] = 0;
        address was = holder[s.lat][s.lon];
        if (d.state == REFUNDED || was != s.holderThen) { s.status = VOID; emit DeedVoid(duelId, s.holderThen, was); return true; }
        s.status = DECIDED;
        holder[s.lat][s.lon] = d.winner;
        decided[s.lat][s.lon] += 1;
        emit DeedDecided(duelId, s.lat, s.lon, was, d.winner);
        return true;
    }
}
