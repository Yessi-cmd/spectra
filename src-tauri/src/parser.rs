use serde::Serialize;
use goblin::mach::{self, Mach, MachO};
use goblin::mach::load_command::CommandVariant;
use goblin::mach::header::{MH_MAGIC, MH_MAGIC_64};
use std::fs;
use std::path::Path;

/// Top-level result: either a single binary or a fat binary with multiple architectures
#[derive(Debug, Serialize, Clone)]
pub struct ParseResult {
    pub file_path: String,
    pub file_size: u64,
    pub is_fat: bool,
    pub architectures: Vec<MachoInfo>,
}

/// Parsed information for a single Mach-O architecture
#[derive(Debug, Serialize, Clone)]
pub struct MachoInfo {
    pub arch_index: usize,
    pub arch_start: u64,   // absolute offset of this arch in the file (0 for non-FAT)
    pub header: MachoHeader,
    pub load_commands: Vec<LoadCommandInfo>,
    pub segments: Vec<SegmentInfo>,
    pub symbols: Vec<SymbolInfo>,
    pub dylibs: Vec<DylibInfo>,
}

/// Mach-O Header information
#[derive(Debug, Serialize, Clone)]
pub struct MachoHeader {
    pub magic: String,
    pub magic_hex: String,
    pub cpu_type: String,
    pub cpu_type_raw: u32,
    pub cpu_subtype: u32,
    pub file_type: String,
    pub n_cmds: u32,
    pub size_of_cmds: u32,
    pub flags: Vec<String>,
    pub is_64bit: bool,
}

/// A single Load Command
#[derive(Debug, Serialize, Clone)]
pub struct LoadCommandInfo {
    pub index: usize,
    pub cmd_type: String,
    pub cmd_id: u32,
    pub cmd_size: u32,
    pub file_offset: u64,  // absolute offset of this LC in the file
    pub details: Vec<DetailField>,
}

/// A key-value detail field for structured display
#[derive(Debug, Serialize, Clone)]
pub struct DetailField {
    pub key: String,
    pub value: String,
    pub value_type: String, // "hex", "string", "number", "path"
}

/// Segment information
#[derive(Debug, Serialize, Clone)]
pub struct SegmentInfo {
    pub name: String,
    pub vm_addr: String,
    pub vm_size: String,
    pub file_offset: String,
    pub file_size: String,
    pub max_prot: String,
    pub init_prot: String,
    pub n_sections: u32,
    pub sections: Vec<SectionInfo>,
}

/// Section information within a segment
#[derive(Debug, Serialize, Clone)]
pub struct SectionInfo {
    pub section_name: String,
    pub segment_name: String,
    pub addr: String,
    pub size: String,
    pub offset: String,
    pub align: u32,
    pub section_type: String,
}

/// Symbol table entry
#[derive(Debug, Serialize, Clone)]
pub struct SymbolInfo {
    pub name: String,
    pub n_type: u8,
    pub n_sect: usize,
    pub n_value: String,
    pub is_external: bool,
    pub is_undefined: bool,
    pub symbol_type: String,
}

/// Dynamic library dependency
#[derive(Debug, Serialize, Clone)]
pub struct DylibInfo {
    pub name: String,
    pub timestamp: u32,
    pub current_version: String,
    pub compatibility_version: String,
}

/// Hex data chunk for the hex viewer
#[derive(Debug, Serialize, Clone)]
pub struct HexChunk {
    pub offset: u64,
    pub bytes: Vec<u8>,
    pub total_size: u64,
}

fn format_cpu_type(cputype: u32) -> String {
    match cputype {
        0x01 => "VAX".to_string(),
        0x06 => "MC680x0".to_string(),
        0x07 => "x86 (i386)".to_string(),
        0x01000007 => "x86_64".to_string(),
        0x0a => "MC98000".to_string(),
        0x0b => "HPPA".to_string(),
        0x0c => "ARM".to_string(),
        0x0100000c => "ARM64 (AArch64)".to_string(),
        0x0d => "MC88000".to_string(),
        0x0e => "SPARC".to_string(),
        0x0f => "i860".to_string(),
        0x12 => "PowerPC".to_string(),
        0x01000012 => "PowerPC64".to_string(),
        _ => format!("Unknown (0x{:x})", cputype),
    }
}

fn read_cstring_at(data: &[u8], offset: usize) -> String {
    if offset >= data.len() { return String::new(); }
    let mut end = offset;
    while end < data.len() && data[end] != 0 { end += 1; }
    String::from_utf8_lossy(&data[offset..end]).to_string()
}

fn format_section_type(flags: u32) -> String {
    match flags & 0xFF {
        0x0 => "S_REGULAR".to_string(),
        0x1 => "S_ZEROFILL".to_string(),
        0x2 => "S_CSTRING_LITERALS".to_string(),
        0x3 => "S_4BYTE_LITERALS".to_string(),
        0x4 => "S_8BYTE_LITERALS".to_string(),
        0x5 => "S_LITERAL_POINTERS".to_string(),
        0x6 => "S_NON_LAZY_SYMBOL_POINTERS".to_string(),
        0x7 => "S_LAZY_SYMBOL_POINTERS".to_string(),
        0x8 => "S_SYMBOL_STUBS".to_string(),
        0x9 => "S_MOD_INIT_FUNC_POINTERS".to_string(),
        0xA => "S_MOD_TERM_FUNC_POINTERS".to_string(),
        0xB => "S_COALESCED".to_string(),
        0xC => "S_GB_ZEROFILL".to_string(),
        0xD => "S_INTERPOSING".to_string(),
        0xE => "S_16BYTE_LITERALS".to_string(),
        0x11 => "S_THREAD_LOCAL_REGULAR".to_string(),
        0x12 => "S_THREAD_LOCAL_ZEROFILL".to_string(),
        0x13 => "S_THREAD_LOCAL_VARIABLES".to_string(),
        0x14 => "S_THREAD_LOCAL_VARIABLE_POINTERS".to_string(),
        0x15 => "S_THREAD_LOCAL_INIT_FUNCTION_POINTERS".to_string(),
        _ => format!("0x{:X}", flags & 0xFF),
    }
}

fn format_file_type(filetype: u32) -> String {
    match filetype {
        1 => "MH_OBJECT (Relocatable object)".to_string(),
        2 => "MH_EXECUTE (Executable)".to_string(),
        3 => "MH_FVMLIB (Fixed VM shared library)".to_string(),
        4 => "MH_CORE (Core dump)".to_string(),
        5 => "MH_PRELOAD (Preloaded executable)".to_string(),
        6 => "MH_DYLIB (Dynamic library)".to_string(),
        7 => "MH_DYLINKER (Dynamic linker)".to_string(),
        8 => "MH_BUNDLE (Bundle)".to_string(),
        9 => "MH_DYLIB_STUB (Dynamic library stub)".to_string(),
        10 => "MH_DSYM (Debug symbols)".to_string(),
        11 => "MH_KEXT_BUNDLE (Kernel extension)".to_string(),
        12 => "MH_FILESET (File set)".to_string(),
        _ => format!("Unknown ({})", filetype),
    }
}

fn format_header_flags(flags: u32) -> Vec<String> {
    let mut result = Vec::new();
    let flag_names: Vec<(u32, &str)> = vec![
        (0x1, "MH_NOUNDEFS"),
        (0x2, "MH_INCRLINK"),
        (0x4, "MH_DYLDLINK"),
        (0x8, "MH_BINDATLOAD"),
        (0x10, "MH_PREBOUND"),
        (0x20, "MH_SPLIT_SEGS"),
        (0x40, "MH_LAZY_INIT"),
        (0x80, "MH_TWOLEVEL"),
        (0x100, "MH_FORCE_FLAT"),
        (0x200, "MH_NOMULTIDEFS"),
        (0x400, "MH_NOFIXPREBINDING"),
        (0x800, "MH_PREBINDABLE"),
        (0x1000, "MH_ALLMODSBOUND"),
        (0x2000, "MH_SUBSECTIONS_VIA_SYMBOLS"),
        (0x4000, "MH_CANONICAL"),
        (0x8000, "MH_WEAK_DEFINES"),
        (0x10000, "MH_BINDS_TO_WEAK"),
        (0x20000, "MH_ALLOW_STACK_EXECUTION"),
        (0x40000, "MH_ROOT_SAFE"),
        (0x80000, "MH_SETUID_SAFE"),
        (0x100000, "MH_NO_REEXPORTED_DYLIBS"),
        (0x200000, "MH_PIE"),
        (0x400000, "MH_DEAD_STRIPPABLE_DYLIB"),
        (0x800000, "MH_HAS_TLV_DESCRIPTORS"),
        (0x1000000, "MH_NO_HEAP_EXECUTION"),
        (0x2000000, "MH_APP_EXTENSION_SAFE"),
    ];
    for (flag, name) in flag_names {
        if flags & flag != 0 {
            result.push(name.to_string());
        }
    }
    result
}

fn parse_symbol_type(n_type: u8) -> String {
    // High bits set → STAB debug symbol
    if n_type & 0xe0 != 0 {
        return match n_type {
            0x20 => "N_GSYM".to_string(),
            0x22 => "N_FNAME".to_string(),
            0x24 => "N_FUN".to_string(),
            0x26 => "N_STSYM".to_string(),
            0x28 => "N_LCSYM".to_string(),
            0x2a => "N_BNSYM".to_string(),
            0x32 => "N_AST".to_string(),
            0x3a => "N_OPT".to_string(),
            0x40 => "N_RSYM".to_string(),
            0x44 => "N_SLINE".to_string(),
            0x4e => "N_ENSYM".to_string(),
            0x60 => "N_SSYM".to_string(),
            0x64 => "N_SO".to_string(),
            0x66 => "N_OSO".to_string(),
            0x80 => "N_LSYM".to_string(),
            0x82 => "N_BINCL".to_string(),
            0x84 => "N_SOL".to_string(),
            0xa0 => "N_PSYM".to_string(),
            0xa2 => "N_EINCL".to_string(),
            0xa4 => "N_ENTRY".to_string(),
            0xc0 => "N_LBRAC".to_string(),
            0xc2 => "N_EXCL".to_string(),
            0xe0 => "N_RBRAC".to_string(),
            0xe2 => "N_BCOMM".to_string(),
            0xe4 => "N_ECOMM".to_string(),
            0xe8 => "N_ECOML".to_string(),
            0xfe => "N_LENG".to_string(),
            _ => format!("STAB(0x{:02X})", n_type),
        };
    }
    // Regular symbol: bits[3:1] = type, bit[0] = external, bit[4] = private-external
    let base = match n_type & 0x0e {
        0x00 => "N_UNDF",
        0x02 => "N_ABS",
        0x0e => "N_SECT",
        0x0c => "N_PBUD",
        0x0a => "N_INDR",
        _    => "N_UNKNOWN",
    };
    let is_ext  = n_type & 0x01 != 0;
    let is_pext = n_type & 0x10 != 0;
    match (is_ext, is_pext) {
        (true, _)  => format!("{} [ext]",  base),
        (_, true)  => format!("{} [pext]", base),
        _          => base.to_string(),
    }
}

fn format_version(version: u32) -> String {
    let major = (version >> 16) & 0xFFFF;
    let minor = (version >> 8) & 0xFF;
    let patch = version & 0xFF;
    format!("{}.{}.{}", major, minor, patch)
}

fn d(key: &str, value: String, vtype: &str) -> DetailField {
    DetailField {
        key: key.to_string(),
        value,
        value_type: vtype.to_string(),
    }
}

fn parse_load_command(index: usize, variant: &CommandVariant, libs: &[&str], data: &[u8], lc_offset: usize) -> LoadCommandInfo {
    let cmd_type = format!("{:?}", variant);
    let cmd_type_short = cmd_type.split('(').next()
        .unwrap_or(&cmd_type)
        .split('{').next()
        .unwrap_or(&cmd_type)
        .trim()
        .to_string();

    let (cmd_id, cmd_size) = match variant {
        CommandVariant::Segment32(seg) => (seg.cmd, seg.cmdsize),
        CommandVariant::Segment64(seg) => (seg.cmd, seg.cmdsize),
        CommandVariant::Symtab(sym) => (sym.cmd, sym.cmdsize),
        CommandVariant::Dysymtab(dsym) => (dsym.cmd, dsym.cmdsize),
        CommandVariant::LoadDylib(dylib) | CommandVariant::IdDylib(dylib) |
        CommandVariant::LazyLoadDylib(dylib) | CommandVariant::ReexportDylib(dylib) |
        CommandVariant::LoadUpwardDylib(dylib) => {
            (dylib.cmd, dylib.cmdsize)
        },
        CommandVariant::DyldInfo(info) | CommandVariant::DyldInfoOnly(info) => {
            (info.cmd, info.cmdsize)
        },
        CommandVariant::Main(ep) => (ep.cmd, ep.cmdsize),
        CommandVariant::Uuid(uuid) => (uuid.cmd, uuid.cmdsize),
        CommandVariant::BuildVersion(bv) => (bv.cmd, bv.cmdsize),
        CommandVariant::SourceVersion(sv) => (sv.cmd, sv.cmdsize),
        CommandVariant::FunctionStarts(fs) | CommandVariant::DataInCode(fs) |
        CommandVariant::CodeSignature(fs) | CommandVariant::DyldExportsTrie(fs) |
        CommandVariant::DyldChainedFixups(fs) => {
            (fs.cmd, fs.cmdsize)
        },
        CommandVariant::LoadDylinker(dl) | CommandVariant::IdDylinker(dl) => {
            (dl.cmd, dl.cmdsize)
        },
        CommandVariant::Rpath(rp) => (rp.cmd, rp.cmdsize),
        _ => (0, 0),
    };

    let details = match variant {
        CommandVariant::Segment32(seg) => {
            let segname = seg.segname.iter().take_while(|&&c| c != 0).map(|&c| c as char).collect::<String>();
            vec![
                d("Segment Name", segname, "string"),
                d("VM Address", format!("0x{:X}", seg.vmaddr), "hex"),
                d("VM Size", format!("0x{:X} ({} bytes)", seg.vmsize, seg.vmsize), "number"),
                d("File Offset", format!("0x{:X}", seg.fileoff), "hex"),
                d("File Size", format!("0x{:X} ({} bytes)", seg.filesize, seg.filesize), "number"),
                d("Max Protection", format!("0x{:X}", seg.maxprot), "hex"),
                d("Init Protection", format!("0x{:X}", seg.initprot), "hex"),
                d("Number of Sections", format!("{}", seg.nsects), "number"),
            ]
        },
        CommandVariant::Segment64(seg) => {
            let segname = seg.segname.iter().take_while(|&&c| c != 0).map(|&c| c as char).collect::<String>();
            vec![
                d("Segment Name", segname, "string"),
                d("VM Address", format!("0x{:016X}", seg.vmaddr), "hex"),
                d("VM Size", format!("0x{:X} ({} bytes)", seg.vmsize, seg.vmsize), "number"),
                d("File Offset", format!("0x{:X}", seg.fileoff), "hex"),
                d("File Size", format!("0x{:X} ({} bytes)", seg.filesize, seg.filesize), "number"),
                d("Max Protection", format!("0x{:X}", seg.maxprot), "hex"),
                d("Init Protection", format!("0x{:X}", seg.initprot), "hex"),
                d("Number of Sections", format!("{}", seg.nsects), "number"),
            ]
        },
        CommandVariant::Uuid(uuid) => {
            let uuid_str = format!("{:02X}{:02X}{:02X}{:02X}-{:02X}{:02X}-{:02X}{:02X}-{:02X}{:02X}-{:02X}{:02X}{:02X}{:02X}{:02X}{:02X}",
                uuid.uuid[0], uuid.uuid[1], uuid.uuid[2], uuid.uuid[3],
                uuid.uuid[4], uuid.uuid[5], uuid.uuid[6], uuid.uuid[7],
                uuid.uuid[8], uuid.uuid[9], uuid.uuid[10], uuid.uuid[11],
                uuid.uuid[12], uuid.uuid[13], uuid.uuid[14], uuid.uuid[15]);
            vec![d("UUID", uuid_str, "string")]
        },
        CommandVariant::LoadDylib(dylib) | CommandVariant::IdDylib(dylib) |
        CommandVariant::LazyLoadDylib(dylib) | CommandVariant::ReexportDylib(dylib) |
        CommandVariant::LoadUpwardDylib(dylib) => {
            let name_offset = dylib.dylib.name as usize;
            // Resolve name from raw load command data
            let lib_name = read_cstring_at(data, lc_offset + name_offset);
            vec![
                d("Library Path", lib_name, "path"),
                d("Name Offset", format!("{}", name_offset), "number"),
                d("Timestamp", format!("{}", dylib.dylib.timestamp), "number"),
                d("Current Version", format_version(dylib.dylib.current_version), "string"),
                d("Compatibility Version", format_version(dylib.dylib.compatibility_version), "string"),
            ]
        },
        CommandVariant::Symtab(symtab) => {
            vec![
                d("Symbol Offset", format!("0x{:X}", symtab.symoff), "hex"),
                d("Number of Symbols", format!("{}", symtab.nsyms), "number"),
                d("String Table Offset", format!("0x{:X}", symtab.stroff), "hex"),
                d("String Table Size", format!("{} bytes", symtab.strsize), "number"),
            ]
        },
        CommandVariant::Dysymtab(dysymtab) => {
            vec![
                d("Local Symbols", format!("{} (starting at {})", dysymtab.nlocalsym, dysymtab.ilocalsym), "number"),
                d("External Symbols", format!("{} (starting at {})", dysymtab.nextdefsym, dysymtab.iextdefsym), "number"),
                d("Undefined Symbols", format!("{} (starting at {})", dysymtab.nundefsym, dysymtab.iundefsym), "number"),
                d("Indirect Symbols", format!("{}", dysymtab.nindirectsyms), "number"),
            ]
        },
        CommandVariant::Main(ep) => {
            vec![
                d("Entry Offset", format!("0x{:X}", ep.entryoff), "hex"),
                d("Stack Size", format!("0x{:X} ({} bytes)", ep.stacksize, ep.stacksize), "number"),
            ]
        },
        CommandVariant::DyldInfo(info) | CommandVariant::DyldInfoOnly(info) => {
            vec![
                d("Rebase Offset", format!("0x{:X}", info.rebase_off), "hex"),
                d("Rebase Size", format!("{} bytes", info.rebase_size), "number"),
                d("Bind Offset", format!("0x{:X}", info.bind_off), "hex"),
                d("Bind Size", format!("{} bytes", info.bind_size), "number"),
                d("Weak Bind Offset", format!("0x{:X}", info.weak_bind_off), "hex"),
                d("Weak Bind Size", format!("{} bytes", info.weak_bind_size), "number"),
                d("Lazy Bind Offset", format!("0x{:X}", info.lazy_bind_off), "hex"),
                d("Lazy Bind Size", format!("{} bytes", info.lazy_bind_size), "number"),
                d("Export Offset", format!("0x{:X}", info.export_off), "hex"),
                d("Export Size", format!("{} bytes", info.export_size), "number"),
            ]
        },
        CommandVariant::BuildVersion(bv) => {
            let platform = match bv.platform {
                1 => "macOS",
                2 => "iOS",
                3 => "tvOS",
                4 => "watchOS",
                5 => "bridgeOS",
                6 => "Mac Catalyst",
                7 => "iOS Simulator",
                8 => "tvOS Simulator",
                9 => "watchOS Simulator",
                10 => "DriverKit",
                _ => "Unknown",
            };
            vec![
                d("Platform", format!("{} ({})", platform, bv.platform), "string"),
                d("Min OS Version", format_version(bv.minos), "string"),
                d("SDK Version", format_version(bv.sdk), "string"),
                d("Number of Tools", format!("{}", bv.ntools), "number"),
            ]
        },
        CommandVariant::SourceVersion(sv) => {
            let a = (sv.version >> 40) & 0xFFFFFF;
            let b = (sv.version >> 30) & 0x3FF;
            let c = (sv.version >> 20) & 0x3FF;
            let dd = (sv.version >> 10) & 0x3FF;
            let e = sv.version & 0x3FF;
            vec![d("Source Version", format!("{}.{}.{}.{}.{}", a, b, c, dd, e), "string")]
        },
        CommandVariant::FunctionStarts(fs) | CommandVariant::DataInCode(fs) |
        CommandVariant::CodeSignature(fs) | CommandVariant::DyldExportsTrie(fs) |
        CommandVariant::DyldChainedFixups(fs) => {
            vec![
                d("Data Offset", format!("0x{:X}", fs.dataoff), "hex"),
                d("Data Size", format!("{} bytes", fs.datasize), "number"),
            ]
        },
        CommandVariant::LoadDylinker(dl) | CommandVariant::IdDylinker(dl) => {
            let name = read_cstring_at(data, lc_offset + dl.name as usize);
            vec![
                d("Dylinker Path", name, "path"),
                d("Name Offset", format!("{}", dl.name), "number"),
            ]
        },
        CommandVariant::Rpath(rp) => {
            let path = read_cstring_at(data, lc_offset + rp.path as usize);
            vec![d("Search Path", path, "path")]
        },
        _ => vec![],
    };

    LoadCommandInfo {
        index,
        cmd_type: cmd_type_short,
        cmd_id,
        cmd_size,
        file_offset: 0,  // filled in by caller with arch_start + lc.offset
        details,
    }
}



fn parse_single_macho(macho: &MachO, arch_index: usize, data: &[u8], arch_start: u64) -> Result<MachoInfo, String> {
    let header = &macho.header;
    let is_64 = macho.is_64;

    let is_le = header.magic == MH_MAGIC || header.magic == MH_MAGIC_64;
    let magic_name = if is_64 {
        if is_le { "MH_MAGIC_64" } else { "MH_CIGAM_64" }
    } else {
        if is_le { "MH_MAGIC" } else { "MH_CIGAM" }
    };
    let magic_hex = format!("0x{:08X}", header.magic);

    let parsed_header = MachoHeader {
        magic: magic_name.to_string(),
        magic_hex,
        cpu_type: format_cpu_type(header.cputype() as u32),
        cpu_type_raw: header.cputype() as u32,
        cpu_subtype: header.cpusubtype() as u32,
        file_type: format_file_type(header.filetype as u32),
        n_cmds: header.ncmds as u32,
        size_of_cmds: header.sizeofcmds as u32,
        flags: format_header_flags(header.flags as u32),
        is_64bit: is_64,
    };

    // Build a list of lib names keyed by dylib load command order
    let libs = &macho.libs;

    // Parse load commands, tracking dylib index for name resolution
    let mut load_commands = Vec::new();
    let mut dylib_lc_count = 0usize;
    for (i, lc) in macho.load_commands.iter().enumerate() {
        let mut cmd_info = parse_load_command(i, &lc.command, libs, data, lc.offset);
        cmd_info.file_offset = arch_start + lc.offset as u64;

        // Post-process: resolve dylib names by matching dylib command order to libs array
        match &lc.command {
            CommandVariant::LoadDylib(_) | CommandVariant::IdDylib(_) |
            CommandVariant::LazyLoadDylib(_) | CommandVariant::ReexportDylib(_) |
            CommandVariant::LoadUpwardDylib(_) => {
                // libs[0] is usually the binary itself for IdDylib, the rest are dependencies
                if dylib_lc_count < libs.len() {
                    let lib_name = libs[dylib_lc_count].to_string();
                    // Update the "Library Path" field in details
                    if let Some(field) = cmd_info.details.iter_mut().find(|f| f.key == "Library Path") {
                        field.value = lib_name;
                    }
                }
                dylib_lc_count += 1;
            },
            _ => {}
        }

        load_commands.push(cmd_info);
    }

    // Parse segments and sections
    let mut segments = Vec::new();
    for seg in &macho.segments {
        let seg_name = seg.name().unwrap_or("??").to_string();
        let mut sections = Vec::new();

        if let Ok(sec_iter) = seg.sections() {
            for (section, _data) in sec_iter {
                let sec_name = section.name().unwrap_or("??").to_string();
                let seg_of_sec = section.segname().unwrap_or("??").to_string();

                sections.push(SectionInfo {
                    section_name: sec_name,
                    segment_name: seg_of_sec,
                    addr: format!("0x{:016X}", section.addr),
                    size: format!("0x{:X} ({} bytes)", section.size, section.size),
                    offset: format!("0x{:X}", section.offset),
                    align: 1 << section.align,
                    section_type: format_section_type(section.flags),
                });
            }
        }

        segments.push(SegmentInfo {
            name: seg_name,
            vm_addr: format!("0x{:016X}", seg.vmaddr),
            vm_size: format!("0x{:X} ({} bytes)", seg.vmsize, seg.vmsize),
            file_offset: format!("0x{:X}", seg.fileoff),
            file_size: format!("0x{:X} ({} bytes)", seg.filesize, seg.filesize),
            max_prot: format!("0x{:X}", seg.maxprot),
            init_prot: format!("0x{:X}", seg.initprot),
            n_sections: sections.len() as u32,
            sections,
        });
    }

    // Parse symbols (limit to first 5000 for performance)
    let mut symbols = Vec::new();
    if let Some(ref symtab) = macho.symbols {
        for sym_result in symtab.iter() {
            if symbols.len() >= 5000 {
                break;
            }
            if let Ok((name, nlist)) = sym_result {
                symbols.push(SymbolInfo {
                    name: name.to_string(),
                    n_type: nlist.n_type,
                    n_sect: nlist.n_sect,
                    n_value: format!("0x{:016X}", nlist.n_value),
                    is_external: nlist.is_global(),
                    is_undefined: nlist.is_undefined(),
                    symbol_type: parse_symbol_type(nlist.n_type),
                });
            }
        }
    }

    // Parse dylib dependencies from load commands (includes version info)
    let mut dylibs = Vec::new();
    for lc in &macho.load_commands {
        match &lc.command {
            CommandVariant::LoadDylib(dylib)
            | CommandVariant::LazyLoadDylib(dylib)
            | CommandVariant::ReexportDylib(dylib)
            | CommandVariant::LoadUpwardDylib(dylib) => {
                let name_offset = dylib.dylib.name as usize;
                let lib_name = read_cstring_at(data, lc.offset + name_offset);
                if !lib_name.is_empty() {
                    dylibs.push(DylibInfo {
                        name: lib_name,
                        timestamp: dylib.dylib.timestamp,
                        current_version: format_version(dylib.dylib.current_version),
                        compatibility_version: format_version(dylib.dylib.compatibility_version),
                    });
                }
            }
            _ => {}
        }
    }

    Ok(MachoInfo {
        arch_index,
        arch_start,
        header: parsed_header,
        load_commands,
        segments,
        symbols,
        dylibs,
    })
}

/// Parse a Mach-O file and return structured information
pub fn parse_macho_file(path: &str) -> Result<ParseResult, String> {
    let file_path = Path::new(path);
    let data = fs::read(file_path).map_err(|e| format!("Failed to read file: {}", e))?;
    let file_size = data.len() as u64;

    match Mach::parse(&data) {
        Ok(Mach::Binary(macho)) => {
            let info = parse_single_macho(&macho, 0, &data, 0)?;
            Ok(ParseResult {
                file_path: path.to_string(),
                file_size,
                is_fat: false,
                architectures: vec![info],
            })
        }
        Ok(Mach::Fat(fat)) => {
            let mut architectures = Vec::new();
            // Collect arch offset/size info before consuming the iterator
            let fat_arches = fat.arches().unwrap_or_default();
            for (i, arch) in fat.into_iter().enumerate() {
                match arch {
                    Ok(mach::SingleArch::MachO(macho)) => {
                        let (arch_data, arch_start) = if i < fat_arches.len() {
                            let fa = &fat_arches[i];
                            let start = fa.offset as usize;
                            let end = (start + fa.size as usize).min(data.len());
                            (&data[start..end], fa.offset as u64)
                        } else {
                            (&data[..], 0u64)
                        };
                        let info = parse_single_macho(&macho, i, arch_data, arch_start)?;
                        architectures.push(info);
                    }
                    _ => {
                        // Skip non-MachO architectures (e.g., archives)
                    }
                }
            }
            if architectures.is_empty() {
                return Err("No valid Mach-O architectures found in fat binary".to_string());
            }
            Ok(ParseResult {
                file_path: path.to_string(),
                file_size,
                is_fat: true,
                architectures,
            })
        }
        Err(e) => Err(format!("Failed to parse Mach-O: {}", e)),
    }
}

/// Read a chunk of hex data from a file
pub fn read_hex_chunk(path: &str, offset: u64, size: u64) -> Result<HexChunk, String> {
    let data = fs::read(path).map_err(|e| format!("Failed to read file: {}", e))?;
    let total_size = data.len() as u64;
    let offset = offset.min(total_size);
    let end = (offset + size).min(total_size);
    let bytes = data[offset as usize..end as usize].to_vec();

    Ok(HexChunk {
        offset,
        bytes,
        total_size,
    })
}
