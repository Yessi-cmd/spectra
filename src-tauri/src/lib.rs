mod parser;

use parser::{ParseResult, HexChunk};

#[tauri::command]
fn parse_file(path: String) -> Result<ParseResult, String> {
    parser::parse_macho_file(&path)
}

#[tauri::command]
fn read_hex_data(path: String, offset: u64, size: u64) -> Result<HexChunk, String> {
    parser::read_hex_chunk(&path, offset, size)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![parse_file, read_hex_data])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
