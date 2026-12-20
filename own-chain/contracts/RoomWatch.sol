// SPDX-License-Identifier: MIT
// NET-NEW contract (ours). It is NOT part of the dev's repo and changes none of the dev's contracts.
//
// RoomWatch: a public record of what Maria's rooms hold, so players can see whose room stays steady.
// A room on her map plays with three tokens it holds: its Eris sets the base of every Charge played there, its Fornax sets
// the Hypobar, and its Tethys feeds the room's spin. A room's owners can withdraw them (her QING.Withdraw), and anyone
// holding the room's token can sell it back for what the room lists (her Redeem). Nobody is forced to keep tokens on a
// room; this contract only records. Anyone can record a room at any time, and our other contracts record it on the way.
// Each record compares the room's three holdings with the last one: any drop is flagged for good (with the block, the
// token and both amounts) and restarts the room's "steady since" block. Additions are never flagged.
// Between two records a withdrawal that is put back is not seen here; Maria's room logs every withdrawal (its
// Withdrawal event) and every token transfer is logged too, so the pages read those for the full story.
// No owner, no switches. It holds no tokens and moves none.
pragma solidity ^0.8.21;

interface IRoomWatchMap { function GetQing(uint256 Waat) external view returns (address); }
interface IRoomWatchQing { function Waat() external view returns (uint256); }
interface IRoomWatchToken { function balanceOf(address who) external view returns (uint256); }

contract RoomWatch {
    address public immutable Map;          // Maria's live MAP: only rooms on her map are recorded
    address public immutable Eris;         // the room's base (her QI.ReactWaat: Eris held / room Entropy)
    address public immutable Fornax;       // the room's Hypobar (her XIE.Power: Fornax held / room Entropy)
    address public immutable Tethys;       // the room's spin (her ZI.Spin: Tethys held / room Entropy)

    struct Record {
        uint64 first;                      // block of the first record
        uint64 since;                      // steady since this block: the first record, or the last drop seen
        uint64 last;                       // block of the latest record
        uint32 drops;                      // how many records found a drop
        uint32 records;
        uint256[3] held;                   // Eris, Fornax, Tethys at the latest record
    }
    mapping(address => Record) private _rooms;
    address[] public rooms;                // every room ever recorded, in order

    event Recorded(address indexed room, uint256 eris, uint256 fornax, uint256 tethys, uint64 since);
    event Dropped(address indexed room, address indexed token, uint256 before, uint256 now_, uint64 lastRecord);

    constructor(address map, address eris, address fornax, address tethys) {
        require(map != address(0) && eris != address(0) && fornax != address(0) && tethys != address(0), "zero address");
        Map = map; Eris = eris; Fornax = fornax; Tethys = tethys;
    }

    /// Records what the room holds now. Anyone may call it. Returns how many blocks the room has been steady.
    function record(address room) external returns (uint256 steadyBlocks) {
        require(onMap(room), "not a room on Maria's map");
        uint256[3] memory h = holdings(room);
        Record storage r = _rooms[room];
        uint64 b = uint64(block.number);
        if (r.records == 0) {
            r.first = b; r.since = b; rooms.push(room);
        } else {
            address[3] memory t = [Eris, Fornax, Tethys];
            bool dropped;
            for (uint256 i = 0; i < 3; i++) if (h[i] < r.held[i]) { dropped = true; emit Dropped(room, t[i], r.held[i], h[i], r.last); }
            if (dropped) { r.drops++; r.since = b; }
        }
        r.held = h; r.last = b; r.records++;
        emit Recorded(room, h[0], h[1], h[2], r.since);
        return b - r.since;
    }

    /// The room's record: (first, since, last, drops, records, held at the latest record). records == 0: never recorded.
    function status(address room) external view returns (uint64 first, uint64 since, uint64 last, uint32 drops, uint32 records, uint256[3] memory held) {
        Record storage r = _rooms[room];
        return (r.first, r.since, r.last, r.drops, r.records, r.held);
    }

    /// What the room holds right now: Eris, Fornax, Tethys. A page compares it with status() to show unrecorded change.
    function holdings(address room) public view returns (uint256[3] memory h) {
        h[0] = IRoomWatchToken(Eris).balanceOf(room);
        h[1] = IRoomWatchToken(Fornax).balanceOf(room);
        h[2] = IRoomWatchToken(Tethys).balanceOf(room);
    }

    function onMap(address room) public view returns (bool) {
        if (room.code.length == 0) return false;
        try IRoomWatchQing(room).Waat() returns (uint256 w) { return IRoomWatchMap(Map).GetQing(w) == room; } catch { return false; }
    }

    function count() external view returns (uint256) { return rooms.length; }
}
