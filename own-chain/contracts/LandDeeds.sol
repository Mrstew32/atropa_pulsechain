// SPDX-License-Identifier: MIT
// NET-NEW contract (ours). It is NOT part of the dev's repo and changes none of the dev's contracts, nor DuelGate.
//
// Land you win in a duel. One LandDeeds per market: it reads that market's DuelGate and claims land in that market's room.
//  - The player who starts a duel can put one square of the room on it, before the opponent matches the stake, so the
//    opponent sees what they are fighting for.
//  - A square nobody holds can be put on any duel. A held square can only be put on a duel the holder is in.
//  - After the duel is settled, the winner claims: the deed is theirs, and in the same transaction the square is claimed
//    on World (World.Code, which runs the winner's own CHEON.Su), so the win also shows on World and earns VITUS.
//  - If the square changed hands in another duel while this one ran, this duel no longer decides it.
// The duel's money is not touched here: the escrow and DuelGate pay exactly as before.
pragma solidity ^0.8.21;

interface IGate {
    struct Duel { address a; address b; address token; uint256 stake; uint256 tradeA; uint256 tradeB; uint256 lockA; uint256 pay; address lauA; address lauB; uint8 state; address winner; }
    function duels(uint256 duelId) external view returns (Duel memory);
}
interface IWorld { function Code(int256 Latitude, int256 Longitude, address Cause) external; }
interface IWar { function World() external view returns (address); }
interface IGwat { function War() external view returns (address); }

contract LandDeeds {
    uint8 constant SETTLED = 4;             // DuelGate state for a paid-out duel

    IGate public immutable Gate;
    IWorld public immutable World;
    address public immutable War;           // where the page finds this world's WAR and GWAT; checked against World below
    address public immutable Gwat;
    address public immutable Room;          // the market's room: duels are played and land is claimed here

    struct Stake { int256 lat; int256 lon; address holderThen; uint8 status; }   // status: 0 none, 1 waiting, 2 used
    mapping(uint256 => Stake) public onDuel;
    mapping(int256 => mapping(int256 => address)) public holder;
    mapping(int256 => mapping(int256 => uint256)) public decided;   // how many duels have decided each square

    event LandStaked(uint256 indexed duelId, int256 lat, int256 lon, address holderThen);
    event DeedDecided(uint256 indexed duelId, int256 lat, int256 lon, address indexed from, address indexed to);
    event DeedVoid(uint256 indexed duelId, address holderThen, address holderNow);
    event WorldClaimed(uint256 indexed duelId, address indexed winner, bool ok);

    constructor(address gate, address world, address war, address gwat, address room) {
        require(IWar(war).World() == world && IGwat(gwat).War() == war, "WAR and GWAT are not wired to this World");
        Gate = IGate(gate); World = IWorld(world); War = war; Gwat = gwat; Room = room;
    }

    /// The player who started the duel puts a square on it, before the opponent matches the stake.
    function stakeLand(uint256 duelId, int256 lat, int256 lon) external {
        IGate.Duel memory d = Gate.duels(duelId);
        require(d.state == 1, "land can only be added before the opponent matches the stake");
        require(msg.sender == d.a, "only the player who started the duel");
        require(onDuel[duelId].status == 0, "this duel already has land on it");
        address h = holder[lat][lon];
        require(h == address(0) || h == d.a || h == d.b, "a held square can only be fought for against its holder");
        onDuel[duelId] = Stake(lat, lon, h, 1);
        emit LandStaked(duelId, lat, lon, h);
    }

    /// After the duel is settled, the winner takes the deed and claims the square on World, from their own wallet.
    function claim(uint256 duelId) external {
        Stake storage s = onDuel[duelId];
        require(s.status == 1, "no land waiting on this duel");
        IGate.Duel memory d = Gate.duels(duelId);
        require(d.state == SETTLED, "the duel is not settled");
        require(msg.sender == d.winner && tx.origin == d.winner, "only the winner, from their own wallet");
        s.status = 2;
        address was = holder[s.lat][s.lon];
        if (was != s.holderThen) { emit DeedVoid(duelId, s.holderThen, was); return; }
        holder[s.lat][s.lon] = d.winner;
        decided[s.lat][s.lon] += 1;
        emit DeedDecided(duelId, s.lat, s.lon, was, d.winner);
        bool ok;
        try World.Code(s.lat, s.lon, Room) { ok = true; } catch { ok = false; }   // out of the room's reach this block: the deed still moves
        emit WorldClaimed(duelId, d.winner, ok);
    }
}
