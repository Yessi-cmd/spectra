// Types matching the Rust backend data structures

export interface ParseResult {
  file_path: string;
  file_size: number;
  is_fat: boolean;
  architectures: MachoInfo[];
}

export interface MachoInfo {
  arch_index: number;
  arch_start: number;
  header: MachoHeader;
  load_commands: LoadCommandInfo[];
  segments: SegmentInfo[];
  symbols: SymbolInfo[];
  dylibs: DylibInfo[];
}

export interface MachoHeader {
  magic: string;
  magic_hex: string;
  cpu_type: string;
  cpu_type_raw: number;
  cpu_subtype: number;
  file_type: string;
  n_cmds: number;
  size_of_cmds: number;
  flags: string[];
  is_64bit: boolean;
}

export interface DetailField {
  key: string;
  value: string;
  value_type: string;
}

export interface LoadCommandInfo {
  index: number;
  cmd_type: string;
  cmd_id: number;
  cmd_size: number;
  file_offset: number;
  details: DetailField[];
}

export interface SegmentInfo {
  name: string;
  vm_addr: string;
  vm_size: string;
  file_offset: string;
  file_size: string;
  max_prot: string;
  init_prot: string;
  n_sections: number;
  sections: SectionInfo[];
}

export interface SectionInfo {
  section_name: string;
  segment_name: string;
  addr: string;
  size: string;
  offset: string;
  align: number;
  section_type: string;
}

export interface SymbolInfo {
  name: string;
  n_type: number;
  n_sect: number;
  n_value: string;
  is_external: boolean;
  is_undefined: boolean;
  symbol_type: string;
}

export interface DylibInfo {
  name: string;
  timestamp: number;
  current_version: string;
  compatibility_version: string;
}

export interface HexChunk {
  offset: number;
  bytes: number[];
  total_size: number;
}

export type TreeNodeType =
  | 'header'
  | 'load_commands'
  | 'load_command'
  | 'segments'
  | 'segment'
  | 'section'
  | 'symbols'
  | 'dylibs'
  | 'dylib'
  | 'flags'
  | 'hex_view';

export interface TreeNode {
  id: string;
  label: string;
  type: TreeNodeType;
  children?: TreeNode[];
  data?: any;
}
