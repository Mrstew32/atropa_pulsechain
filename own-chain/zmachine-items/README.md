# Items: Maria's Property 31

## How the "Rule 31" search came out

The search was for "Rule 31 pump". Every "31" in this repository and in Clad's game repository was checked:
- every file and every commit;
- every way of writing it (Rule31, Rule #31, rule_31, XXXI, "thirty-one", 第31条);
- item 31 of every numbered list.

Maria's numbered project rules stop at 21, and no "31" in either repository is tied to pumping. The only 31 that is a
game rule is **property 31 of her Z-Machine** (`solidity/bin/zmachine.yul`, line 144). Her checklist calls it "ERC-20
Dynamic Balance Override (Object Property 31)" (`lore/zmachine_implementation_log.md`). Her own pump formula (Fornax,
Eris and Tethys in a room raise what every move there gives) is a separate thing and has no number.

## What property 31 does

`getObjectProperty(item, 31, address)` returns that address's balance of the token linked to the item. A token
held becomes an item carried:
- The token is linked with `bindTokenAddress(item, token)`. Her front end does this for each item of a custom game
  (`frontend/datamost.js`, line 10956).
- Her inventory command lists an item when the player holds its token (`zmachineParser.yul`, `getInventoryBalance`).
- Any other property id reads her game data instead.
- The address can be a player's LAU. Her move formula reads the LAU: `Power()` in `domain/soeng/04_xie.sol` counts
  `Fornax.balanceOf(Alpha.On.Phi)`, and `On.Phi` is the player's LAU (`domain/dan/01_cho.sol`, line 105).

## The five power tokens on her items

Item ids and names are hers (`zmachineParser.yul`).

| Item | Id | Token | What the token does in her game |
|---|---|---|---|
| Magic Sword | 60 | Fornax | in a room it is the pump, Hypobar for every move there; on your LAU it adds to your Epibar |
| Energy Pack | 52 | Eris | in a room it sets the base of every Charge there |
| Fire Key | 62 | Fomalhaute | on your LAU it is the ceiling of your Charge |
| Golden Crown | 61 | Tethys | in a room and on your LAU it feeds VITUS on World |
| Keycard | 51 | Phobos | the Zürich room's own token |

Item 50, her Gold Token, stays unlinked. Her `take` command pays it out of the Z-Machine's own balance, and the
Z-Machine must hold nothing (see below).

## What her Z-Machine leaves open

It stores an owner at deploy and never checks it. Everything below was shown on a local copy of mainnet with
throwaway accounts:

1. **Anyone can re-link an item.** A stranger linked the Magic Sword to a "token" they wrote that says every wallet
   holds a million. Property 31 then said Cat held a million, and her inventory listed the sword. Anyone can put the
   link back.
2. **Anyone can swap the parser** the Z-Machine hands control to (`bindParserAddress`).
3. **Anyone can send out what it holds** (`executeTokenReward`). One Eris sent to it by mistake went to a stranger.
4. **Anyone can pull from a wallet that approved it** (`executeTokenPayment`). Ben approved it, and a stranger moved
   his 2 Fornax into it and then out to themselves.
5. **A token call can silently fail.** Her code never checks that a token call worked. At the gas a wallet
   estimates, the inner transfer runs out of gas, the transaction succeeds, and nothing moves. A player's "reward"
   can pay nothing.
6. **Anyone can play as anyone.** `parseCommand` takes the player as an argument: a stranger moved Ann out of the
   start room without her signing anything.
7. **Item spots are shared by everyone.** Her `take` and `use` commands keep one spot per item for all players.
   Once anyone takes an item, every player's inventory lists it, and swiping the Keycard checks that shared spot,
   not Phobos. (Read from her code, not run.)
8. **Her command parser does not fit on mainnet.** It is 25,535 bytes; the limit is 24,576. On PulseChain, only the
   Z-Machine's own calls run, property 31 among them. Inventory, take and use do not.

Rules that follow from this, and that the page keeps:
- the Z-Machine never holds a token;
- no player ever approves it;
- nothing that moves money trusts what it reads.

Our gate already forwards object ids below `DUEL_BASE` to it untouched (`contracts/DuelGate.sol`, line 297). The
duels never use those ids.

## The Items panel (`mainnet-setup/play.html`)

The panel reads the market's own Z-Machine, the one the gate names, and shows each item:
- the token it should read, and how much is in the player's wallet and LAU;
- whether it is carried: the wallet counts, as in her inventory.

The page knows which token each item should read and checks the link first:
- **Linked:** the numbers come through property 31.
- **Not linked yet:** the numbers come from the token itself, with a "Link it" button. That is one small transaction,
  and anyone may send it.
- **Re-linked by someone:** the page says so, names the contract, keeps reading the right token, and offers
  "Put the link back".

The panel also tells players never to send tokens to the Z-Machine or approve it. Setup is unchanged: after setup,
the host links the five items from this panel, about 44,000 gas each (about 140 PLS for all five at the gas price
in `MAP.md`).

## Tests (local copies of PulseChain mainnet only)

Both tests ran on an anvil fork with chain id 31337 and mainnet's 24,576-byte code limit. Nothing was sent to
mainnet or testnet.

**`rehearse_items.js`** (`rehearse_items.out.txt`): 35 checks, 6 open doors shown, 0 failures.
- The Z-Machine compiled here is the same bytecode `setup.html` deploys, and it fits.
- The parser is refused on a chain with mainnet's limit. For the inventory part only, its code is placed on the
  local copy directly.
- Five links are set. Property 31 matches each balance for Ann's wallet and her LAU, and reads 0 for Ben.
- Her inventory lists exactly what Ann holds. When Ann sends her Fornax to Ben, the Magic Sword goes to Ben.
- Each open door above is shown and then put right.

**`test_items_page.js`** (`test_items_page.out.txt`): 19 passed, 0 failed. It drives `play.html` in headless
Chromium:
- before the links, every item reads its token itself;
- Ann links all five from the page, and the numbers stay the same through the Z-Machine;
- a stranger's fake link is flagged while the page keeps reading Fornax, and one button puts it back;
- Ben sees nothing carried and no LAU line;
- the page fits a 400-pixel screen, with no page errors.

Screenshots: `items_panel.png`, `items_relinked.png`.

Run them (anvil fork with `--chain-id 31337 --code-size-limit 24576`):

    LOCAL_RPC=http://127.0.0.1:PORT node rehearse_items.js <solc-0.8.21> <scratch dir>
    node test_items_page.js <combined json with DuelGate> <solc-0.8.21> http://127.0.0.1:PORT

`Fake.sol` is a test-only contract for the stranger's fake link.
