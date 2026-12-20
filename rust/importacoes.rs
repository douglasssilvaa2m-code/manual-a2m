// Buffer exclusivo da instância WASM. O modelo de metas aceita até 100 linhas.
const LIMIT: usize = 100;
static mut VALUES: [f64; LIMIT] = [0.0; LIMIT];

#[no_mangle]
pub extern "C" fn values_ptr() -> *mut f64 {
    (&raw mut VALUES).cast()
}

#[no_mangle]
pub extern "C" fn total_ok(count: usize, expected: f64, tolerance: f64) -> bool {
    if count > LIMIT || !expected.is_finite() || !tolerance.is_finite() || tolerance < 0.0 {
        return false;
    }
    // Sem callbacks nem memória compartilhada. JS escreve antes da chamada.
    let values = unsafe { std::slice::from_raw_parts(values_ptr(), count) };
    let sum = values.iter().fold(0.0, |acc, value| acc + value);
    (sum - expected).abs() <= tolerance
}

#[no_mangle]
pub extern "C" fn balance_ok(target: f64, recovered: f64, balance: f64) -> bool {
    balance.is_finite() && (balance - (target - recovered)).abs() <= 0.03
}
