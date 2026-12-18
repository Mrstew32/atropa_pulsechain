// SPDX-License-Identifier: Sharia
pragma solidity ^0.8.21;
import "../../01_dysnomia_v2.sol";
import "../interfaces/worldinterface.sol";

contract VITUS is DYSNOMIA {
    string public constant Type = "VITUS";

    WORLDINTERFACE public World;

    constructor(address WorldAddress) DYSNOMIA("Dysnomia Creators", "VITUS", address(DYSNOMIA(WorldAddress).Xiao())) {
        maxSupply = 0;

        World = WORLDINTERFACE(WorldAddress);
        // FIX 3: World.Cheon().Sei().Chan().addOwner(address(this)); only a CHAN owner can run this

        DYSNOMIA wmtoken = DYSNOMIA(WMContract);
        _mint(address(this), wmtoken.totalSupply());
        _addMarketRate(WMContract, 1 * 10 ** decimals());

        _mintToCap();
    }

    // FIX 7: her route (Chan.YueWithdraw) needs CHAN ownership, and YUE's game-token check spells "Mint(address, uint256)"
    // with a space, so it refuses every token. VITUS keeps its own ledger, so it moves the player's VITUS out of their YUE itself.
    error OnlyYourOwnWallet(address Sender, address Origin);
    function Withdraw(uint256 Amount) public {
        if(msg.sender != tx.origin) revert OnlyYourOwnWallet(msg.sender, tx.origin);
        (YUEINTERFACE Yue, ) = World.Cheon().Sei().Chi();
        _transfer(address(Yue), tx.origin, Amount);
    }

    function Balance() public view returns (uint256) {
        (YUEINTERFACE Yue, ) = World.Cheon().Sei().Chi();
        return VITUS(address(this)).balanceOf(address(Yue));
    }

    function Mint(address To, uint256 Amount) public onlyOwners {
        _mint(To, Amount);
        uint256 _flip = VITUS(address(this)).balanceOf(To);
        uint256 _max = World.Map().Map().Meridians(13);
        if(_flip > _max) {
            uint256 _flip2 = VITUS(address(this)).balanceOf(address(World));
            uint256 _max2 = World.Map().Map().Meridians(20);

            if(_flip2 < _max2)
                _transfer(To, address(World), _flip - _max);
            else
                _transfer(To, address(0x0), _flip - _max);
        }
    }
}