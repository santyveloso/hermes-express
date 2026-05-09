use serde::Serialize;
use std::fs;
use std::path::Path;

#[derive(Serialize)]
pub struct VaultEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub is_markdown: bool,
    pub size: u64,
}

fn expand_tilde(path: &str) -> String {
    if let Some(rest) = path.strip_prefix("~/") {
        if let Ok(home) = std::env::var("HOME") {
            return format!("{}/{}", home, rest);
        }
    }
    path.to_string()
}

#[tauri::command]
pub fn list_vault_files(path: String) -> Result<Vec<VaultEntry>, String> {
    let entries = fs::read_dir(&path).map_err(|e| format!("Failed to read directory: {}", e))?;
    let mut items: Vec<VaultEntry> = Vec::new();

    for entry in entries {
        let entry = entry.map_err(|e| format!("Failed to read entry: {}", e))?;
        let name = entry.file_name().to_string_lossy().to_string();
        let full_path = entry.path().to_string_lossy().to_string();
        let metadata = entry.metadata().ok();
        let is_dir = entry.file_type().map(|t| t.is_dir()).unwrap_or(false);
        let is_markdown = !is_dir && name.ends_with(".md");
        let size = metadata.map(|m| m.len()).unwrap_or(0);

        if name.starts_with('.') {
            continue;
        }

        items.push(VaultEntry {
            name,
            path: full_path,
            is_dir,
            is_markdown,
            size,
        });
    }

    items.sort_by(|a, b| {
        if a.is_dir != b.is_dir {
            b.is_dir.cmp(&a.is_dir)
        } else {
            a.name.to_lowercase().cmp(&b.name.to_lowercase())
        }
    });

    Ok(items)
}

#[tauri::command]
pub fn read_vault_file(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|e| format!("Failed to read file: {}", e))
}

#[tauri::command]
pub fn search_vault(path: String, query: String) -> Result<Vec<VaultEntry>, String> {
    let mut results = Vec::new();
    results.extend(walk_dir(&path, &query, 0)?);
    results.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(results)
}

fn walk_dir(dir: &str, query: &str, depth: i32) -> Result<Vec<VaultEntry>, String> {
    if depth > 5 {
        return Ok(Vec::new());
    }
    let mut results = Vec::new();
    let entries = fs::read_dir(dir).map_err(|e| format!("Failed to read directory: {}", e))?;
    let query_lower = query.to_lowercase();

    for entry in entries {
        let entry = entry.map_err(|e| format!("Failed to read entry: {}", e))?;
        let name = entry.file_name().to_string_lossy().to_string();
        let full_path = entry.path().to_string_lossy().to_string();
        let is_dir = entry.file_type().map(|t| t.is_dir()).unwrap_or(false);
        let metadata = entry.metadata().ok();

        if name.starts_with('.') {
            continue;
        }

        if name.to_lowercase().contains(&query_lower) && name.ends_with(".md") {
            results.push(VaultEntry {
                name: name.clone(),
                path: full_path.clone(),
                is_dir: false,
                is_markdown: true,
                size: metadata.map(|m| m.len()).unwrap_or(0),
            });
        }

        if is_dir {
            results.extend(walk_dir(&full_path, query, depth + 1)?);
        }
    }

    Ok(results)
}

#[tauri::command]
pub fn get_vault_root() -> Result<String, String> {
    // On Windows, try native Windows paths first; on other platforms, try WSL-style paths.
    let candidates: Vec<String> = if cfg!(target_os = "windows") {
        vec![
            "C:\\Users\\duart\\Desktop\\Hermes\\Hermes".to_string(),
            expand_tilde("~/Documents/Obsidian Vault"),
            expand_tilde("~/Obsidian"),
            expand_tilde("~/vault"),
        ]
    } else {
        vec![
            "/mnt/c/Users/duart/Desktop/Hermes/Hermes".to_string(),
            expand_tilde("~/Documents/Obsidian Vault"),
            expand_tilde("~/Obsidian"),
            expand_tilde("~/vault"),
        ]
    };

    for path in &candidates {
        if Path::new(path).exists() {
            return Ok(path.to_string());
        }
    }

    // If none found, return the first candidate as a default so the frontend shows the
    // "Vault Not Found" fallback UI with meaningful context.
    Err(format!("Obsidian vault not found (tried: {:?})", candidates))
}

#[tauri::command]
pub fn get_file_size(path: String) -> Result<u64, String> {
    fs::metadata(&path)
        .map(|m| m.len())
        .map_err(|e| format!("Failed to get file size: {}", e))
}
