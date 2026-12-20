use calamine::{DataRef, Reader, Xlsx};
use serde_json::{json, Value};
use std::{cell::RefCell, collections::BTreeMap, io::Cursor};

thread_local! {
    static INPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static OUTPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

#[no_mangle]
pub extern "C" fn input(size: usize) -> *mut u8 {
    INPUT.with_borrow_mut(|buf| {
        buf.resize(size, 0);
        buf.as_mut_ptr()
    })
}

fn value(data: &DataRef) -> Option<Value> {
    Some(match data {
        DataRef::Float(n) if n.is_finite() => json!(n),
        DataRef::Int(n) => json!(n),
        DataRef::String(s) => json!(s),
        DataRef::SharedString(s) => json!(s),
        DataRef::Bool(b) => json!(b),
        DataRef::DateTime(d) => json!(d.as_f64()),
        DataRef::Empty => Value::Null,
        _ => return None,
    })
}

fn read(bytes: &[u8], productivity: bool) -> Option<Value> {
    let mut book = Xlsx::new(Cursor::new(bytes)).ok()?;
    let names = book.sheet_names();
    let mut sheets = BTreeMap::new();
    let mut slots = 0;
    for name in &names {
        if productivity && !name.trim().to_uppercase().starts_with("PRODUTIVIDADE") {
            continue;
        }
        let mut reader = book.worksheet_cells_reader(name).ok()?;
        let dims = reader.dimensions();
        let start = if productivity { 7 } else { dims.start.1 };
        let mut end = dims.end.0;
        let mut rows = BTreeMap::<u32, Vec<Value>>::new();
        while let Some(cell) = reader.next_cell().ok()? {
            let (r, c) = cell.get_position();
            end = end.max(r);
            if productivity && !(7..=15).contains(&c) { continue; }
            if matches!(cell.get_value(), DataRef::Empty) { continue; }
            let col = c.checked_sub(start)? as usize;
            if col > 1024 { return None; }
            let row = rows.entry(r).or_default();
            if row.len() <= col {
                slots += col + 1 - row.len();
                if slots > 500_000 { return None; }
                row.resize(col + 1, Value::Null);
            }
            row[col] = value(cell.get_value())?;
        }
        let data = if productivity {
            // O modelo exige um rótulo em H em cada linha do bloco.
            rows.retain(|_, row| row[0].is_string());
            json!({"end":end, "rows":rows})
        } else {
            Value::Array(rows.into_values().map(Value::Array).collect())
        };
        sheets.insert(name, data);
    }
    Some(json!({"SheetNames":names, "Sheets":sheets}))
}

#[no_mangle]
pub extern "C" fn decode(productivity: bool) -> usize {
    let result = INPUT.with_borrow(|buf| read(buf, productivity));
    OUTPUT.with_borrow_mut(|out| {
        *out = result.and_then(|v| serde_json::to_vec(&v).ok()).unwrap_or_default();
        out.len()
    })
}

#[no_mangle]
pub extern "C" fn output() -> *const u8 {
    OUTPUT.with_borrow(|out| out.as_ptr())
}
