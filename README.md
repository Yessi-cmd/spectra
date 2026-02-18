# Spectra — Mach-O File Visualizer

A lightweight, fast Mach-O binary analysis tool built with **Tauri 2 + React + Rust**.

![Spectra Screenshot](docs/screenshot.png)

## Features

- **Parse Mach-O & FAT binaries** — supports executables, dylibs, object files, kexts, and more
- **Full structure tree** — Header, Load Commands, Segments, Sections, Symbols, Dynamic Libraries
- **Hex View** — paginated hex viewer with seek slider and jump-to-offset input
- **Cross-navigation** — double-click any tree node to jump to its bytes in Hex View with highlight
- **Section → Hex** — "View in Hex" button on any Section detail page
- **Symbol search** — real-time filter across thousands of symbols
- **Rich symbol types** — N_SECT, N_FUN, N_SO, N_GSYM, STAB debug symbols, and more
- **LC_RPATH** — rpath search paths are parsed and displayed
- **DylibInfo** — accurate current/compat version for each dependency
- **FAT binary support** — switch between architectures (x86_64, ARM64, …)
- **Drag & drop** — drop a file anywhere to open it (even when another file is open)
- **Recent files** — quick-access dropdown in the toolbar
- **Resizable sidebar** — drag the divider to adjust panel widths
- **Copy to clipboard** — click the copy icon on any value in the detail panel
- **Keyboard navigation** — arrow keys to move through the structure tree
- **Window title** — updates to the current file name

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Desktop shell | [Tauri 2](https://tauri.app) |
| Frontend | React 19 + TypeScript + Vite |
| Mach-O parsing | [goblin](https://github.com/m4b/goblin) (Rust) |
| Styling | Pure CSS (no UI library) |

## Getting Started

### Prerequisites

- [Rust](https://rustup.rs) (stable)
- [Node.js](https://nodejs.org) ≥ 18
- macOS (Tauri desktop target)

### Development

```bash
npm install
npm run tauri dev
```

### Build

```bash
npm run tauri build
```

The `.app` bundle will be in `src-tauri/target/release/bundle/macos/`.

## Project Structure

```
Spectra/
├── src/                    # React frontend
│   ├── App.tsx             # Root component, state management
│   ├── types.ts            # TypeScript interfaces (mirrors Rust structs)
│   └── components/
│       ├── Toolbar.tsx     # Top bar, recent files dropdown
│       ├── Sidebar.tsx     # Tree navigator with keyboard support
│       ├── DetailPanel.tsx # Right-side detail views for each node type
│       ├── HexViewer.tsx   # Paginated hex viewer with highlight
│       └── WelcomeScreen.tsx
├── src-tauri/
│   └── src/
│       ├── lib.rs          # Tauri command handlers
│       └── parser.rs       # Mach-O parser (goblin wrapper)
└── index.html
```

## License

MIT
