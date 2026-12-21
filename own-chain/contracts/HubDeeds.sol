// SPDX-License-Identifier: MIT
// NET-NEW contract (ours). It is NOT part of the dev's repo and changes none of the dev's contracts, nor DuelGate.
//
// Land duels across connected Worlds. One HubDeeds per market, registered on that market's DuelGate as its land add-on
// (in place of LandDeeds). It works like LandDeeds, with two changes:
//  - A square is a square in one of the WorldHub's connected Worlds: (World id, latitude, longitude), in the market's room.
//  - Each player can put one square on a duel, so a duel can set "my square in this World" against "your square in that
//    World". The winner takes the deed to every square on the duel.
// The rules for putting a square on a duel are LandDeeds' rules, applied to each side:
//  - Only before the opponent matches the stake, so both players see what they are fighting for.
//  - A square nobody holds: either player can put it on their side. A held square: only its holder, on a duel they are in.
//    Nobody can put someone else's square on a duel.
//  - A square is on one duel at a time. When that duel is over (settled or refunded), the square is free for the next.
//  - A settled duel gives the deeds to the winner (anyone can record that: resolve). A refunded one decides nothing (void).
//    A square that changed hands while its duel was played is void too.
//  - The winner claims from their own wallet: the deeds move and, in the same transaction, each square is claimed on its
//    World (World.Code, which runs the winner's own CHEON.Su). If a World refuses on that block, the deed still moves.
// The duel's money is not touched here: the escrow and DuelGate pay exactly as before.
pragma solidity ^0.8.21;

interface IHubDeedsGate {
    struct Duel { address a; address b; address token; uint256 stake; uint256 tradeA; uint256 tradeB; uint256 lockA; uint256 pay; address lauA; address lauB; uint8 state; address winner; }
    function duels(uint256 duelId) external view returns (Duel memory);
    function Room() external view returns (address);
}
interface IHubDeedsHub { function count() external view returns (uint256); function worldAt(uint256 id) external view returns (address); }
interface IHubDeedsWorld { function Code(int256 Latitude, int256 Longitude, address Cause) external; }

contract HubDeeds {
    uint8 constant STAKED_BY_A = 1;         // DuelGate state before the opponent matches the stake
    uint8 constant SETTLED = 4;             // DuelGate state for a paid-out duel
    uint8 constant REFUNDED = 5;            // DuelGate state for a duel whose stakes went back
    uint8 public constant WAITING = 1;      // land statuses
    uint8 public constant DECIDED = 2;
    uint8 public constant VOID = 3;

    IHubDeedsGate public immutable Gate;
    IHubDeedsHub public immutable Hub;
    address public immutable Room;          // the market's room: duels are played and land is claimed here

    struct Stake { uint256 world; int256 lat; int256 lon; address holderThen; uint8 status; }  // status: 0 none, 1 waiting, 2 decided, 3 void
    mapping(uint256 => mapping(uint8 => Stake)) public onDuel;                       // duel => side (0: player A, 1: player B)
    mapping(uint256 => mapping(int256 => mapping(int256 => address))) public holder;  // World id => lat => lon
    mapping(uint256 => mapping(int256 => mapping(int256 => uint256))) public decided; // how many duels have decided each square
    mapping(uint256 => mapping(int256 => mapping(int256 => uint256))) public activeDuel; // the duel a square is on now (0: none)
    mapping(uint256 => mapping(int256 => mapping(int256 => uint8))) public activeSide;
    mapping(uint256 => mapping(uint8 => bool)) public worldClaimed;
    uint256 private _lock = 1;

    event LandStaked(uint256 indexed duelId, uint8 side, uint256 world, int256 lat, int256 lon, address holderThen);
    event DeedDecided(uint256 indexed duelId, uint8 side, uint256 world, int256 lat, int256 lon, address indexed from, address indexed to);
    event DeedVoid(uint256 indexed duelId, uint8 side, address holderThen, address holderNow);
    event WorldClaimed(uint256 indexed duelId, uint8 side, uint256 world, address indexed winner, bool ok);

    modifier lock() { require(_lock == 1, "busy"); _lock = 2; _; _lock = 1; }

    constructor(address gate, address hub) {
        address room = IHubDeedsGate(gate).Room();
        require(room != address(0), "the gate has no room");
        require(IHubDeedsHub(hub).count() > 0, "the hub has no Worlds");
        Gate = IHubDeedsGate(gate); Hub = IHubDeedsHub(hub); Room = room;
    }

    /// Puts a square of a connected World on your side of a duel, before the opponent matches the stake.
    function stakeLand(uint256 duelId, uint256 world, int256 lat, int256 lon) external lock {
        IHubDeedsGate.Duel memory d = Gate.duels(duelId);
        require(d.state == STAKED_BY_A, "land can only be added before the opponent matches the stake");
        uint8 side;
        if (msg.sender == d.a) side = 0; else if (msg.sender == d.b) side = 1; else revert("only the two players put land on a duel");
        require(onDuel[duelId][side].status == 0, "you already put a square on this duel");
        require(world < Hub.count(), "no such World on the hub");
        uint256 prior = activeDuel[world][lat][lon];
        if (prior != 0) require(_resolve(prior, activeSide[world][lat][lon]), "that square is on a duel that is still being played");
        address h = holder[world][lat][lon];
        if (h != address(0)) require(msg.sender == h, "only the square's holder puts it on a duel");
        onDuel[duelId][side] = Stake(world, lat, lon, h, WAITING);
        activeDuel[world][lat][lon] = duelId;
        activeSide[world][lat][lon] = side;
        emit LandStaked(duelId, side, world, lat, lon, h);
    }

    /// Records the outcome of a land duel that is over, for both sides. Anyone can call it. False while it is being played.
    function resolve(uint256 duelId) external lock returns (bool) {
        require(onDuel[duelId][0].status == WAITING || onDuel[duelId][1].status == WAITING, "no land waiting on this duel");
        bool a = _resolve(duelId, 0); bool b = _resolve(duelId, 1);
        return a && b;
    }

    /// After the duel is settled, the winner takes the deeds and claims each square on its World, from their own wallet.
    function claim(uint256 duelId) external lock {
        require(onDuel[duelId][0].status != 0 || onDuel[duelId][1].status != 0, "no land on this duel");
        IHubDeedsGate.Duel memory d = Gate.duels(duelId);
        require(d.state == SETTLED, "the duel is not settled");
        require(msg.sender == d.winner && tx.origin == d.winner, "only the winner, from their own wallet");
        bool any;
        for (uint8 side = 0; side < 2; side++) {
            Stake storage s = onDuel[duelId][side];
            if (s.status == 0) continue;
            _resolve(duelId, side);
            if (s.status != DECIDED || worldClaimed[duelId][side] || holder[s.world][s.lat][s.lon] != d.winner) continue;
            worldClaimed[duelId][side] = true; any = true;
            bool ok; uint256 g = gasleft();
            try IHubDeedsWorld(Hub.worldAt(s.world)).Code(s.lat, s.lon, Room) { ok = true; }
            catch { require(gasleft() > g / 4, "not enough gas for the World claim: send more gas"); ok = false; }   // refused this block: the deed still moved
            // Out of gas k calls deep inside World leaves about k/64 behind (EIP-150: each level keeps back 1/64); 1/4 covers up to 16
            // levels and reverts everything here, so a low gas limit never spends a World claim.
            emit WorldClaimed(duelId, side, s.world, d.winner, ok);
        }
        require(any, "nothing left to claim on this duel");
    }

    /// True if this player is defending the square on their side of this duel: they held it when it went on the duel and
    /// still do. The gate reads it when the relay accepts the duel (home turf).
    function defends(uint256 duelId, address player) external view returns (bool) {
        IHubDeedsGate.Duel memory d = Gate.duels(duelId);
        uint8 side;
        if (player == d.a) side = 0; else if (player == d.b) side = 1; else return false;
        Stake storage s = onDuel[duelId][side];
        return player != address(0) && s.status == WAITING && s.holderThen == player && holder[s.world][s.lat][s.lon] == player;
    }

    function _resolve(uint256 duelId, uint8 side) internal returns (bool) {
        Stake storage s = onDuel[duelId][side];
        if (s.status != WAITING) return true;
        IHubDeedsGate.Duel memory d = Gate.duels(duelId);
        if (d.state != SETTLED && d.state != REFUNDED) return false;
        if (activeDuel[s.world][s.lat][s.lon] == duelId) activeDuel[s.world][s.lat][s.lon] = 0;
        address was = holder[s.world][s.lat][s.lon];
        if (d.state == REFUNDED || was != s.holderThen) { s.status = VOID; emit DeedVoid(duelId, side, s.holderThen, was); return true; }
        s.status = DECIDED;
        holder[s.world][s.lat][s.lon] = d.winner;
        decided[s.world][s.lat][s.lon] += 1;
        emit DeedDecided(duelId, side, s.world, s.lat, s.lon, was, d.winner);
        return true;
    }
}
