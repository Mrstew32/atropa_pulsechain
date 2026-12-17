object "Host" { code {
    let target := 0x00000000000000000000000000000000000C0DE2
    if iszero(calldatasize()) { target := 0x00000000000000000000000000000000000C0DE1 }
    calldatacopy(0, 0, calldatasize())
    let ok := delegatecall(gas(), target, 0, calldatasize(), 0, 0)
    returndatacopy(0, 0, returndatasize())
    if iszero(ok) { revert(0, returndatasize()) }
    return(0, returndatasize()) } }