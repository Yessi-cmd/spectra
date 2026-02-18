import { useState, useEffect, useCallback, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { HexChunk } from '../types';

interface HexViewerProps {
    filePath: string;
    initialOffset?: number;
    highlightStart?: number;
    highlightLength?: number;
}

const BYTES_PER_ROW = 16;
const CHUNK_SIZE = 65536; // 64 KB per page

function byteToHex(byte: number): string {
    return byte.toString(16).toUpperCase().padStart(2, '0');
}

function byteToPrintable(byte: number): string {
    return byte >= 0x20 && byte <= 0x7e ? String.fromCharCode(byte) : '.';
}

function formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function HexViewer({ filePath, initialOffset = 0, highlightStart, highlightLength = 0 }: HexViewerProps) {
    const hasHighlight = highlightStart !== undefined && highlightLength > 0;
    const highlightEnd = hasHighlight ? highlightStart! + highlightLength : -1;

    const isByteHighlighted = (fileOffset: number) =>
        hasHighlight && fileOffset >= highlightStart! && fileOffset < highlightEnd;
    const [chunk, setChunk] = useState<HexChunk | null>(null);
    const [offset, setOffset] = useState(initialOffset);
    const [loading, setLoading] = useState(false);
    const [jumpInput, setJumpInput] = useState('');
    const jumpInputRef = useRef<HTMLInputElement>(null);

    const loadChunk = useCallback(async (off: number) => {
        setLoading(true);
        try {
            const result = await invoke<HexChunk>('read_hex_data', {
                path: filePath,
                offset: off,
                size: CHUNK_SIZE,
            });
            setChunk(result);
            setOffset(off);
        } catch (e) {
            console.error('Failed to load hex data:', e);
        }
        setLoading(false);
    }, [filePath]);

    useEffect(() => {
        loadChunk(initialOffset);
    }, [filePath, initialOffset, loadChunk]);

    const handleJump = useCallback(() => {
        const raw = jumpInput.trim();
        if (!raw) return;
        const parsed = raw.startsWith('0x') || raw.startsWith('0X')
            ? parseInt(raw, 16)
            : /^[0-9a-fA-F]+$/.test(raw) && raw.length > 4
                ? parseInt(raw, 16)
                : parseInt(raw, 10);
        if (!isNaN(parsed) && chunk) {
            const aligned = Math.max(0, Math.floor(parsed / BYTES_PER_ROW) * BYTES_PER_ROW);
            const pageStart = Math.floor(aligned / CHUNK_SIZE) * CHUNK_SIZE;
            loadChunk(Math.min(pageStart, chunk.total_size - 1));
        }
    }, [jumpInput, chunk, loadChunk]);

    const handleSliderChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        if (!chunk) return;
        const val = Number(e.target.value);
        const pageStart = Math.floor(val / CHUNK_SIZE) * CHUNK_SIZE;
        loadChunk(pageStart);
    }, [chunk, loadChunk]);

    const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
        if (e.key === 'Enter') handleJump();
    }, [handleJump]);

    if (!chunk) {
        return (
            <div className="hex-viewer">
                <div className="hex-viewer-header">Loading...</div>
            </div>
        );
    }

    const rows: number[][] = [];
    for (let i = 0; i < chunk.bytes.length; i += BYTES_PER_ROW) {
        rows.push(chunk.bytes.slice(i, i + BYTES_PER_ROW));
    }

    const totalPages = Math.ceil(chunk.total_size / CHUNK_SIZE);
    const currentPage = Math.floor(offset / CHUNK_SIZE) + 1;
    const canPrev = offset > 0;
    const canNext = offset + CHUNK_SIZE < chunk.total_size;
    const progressPercent = chunk.total_size > 0 ? (offset / chunk.total_size) * 100 : 0;

    return (
        <div className="hex-viewer">
            {/* Top info bar */}
            <div className="hex-viewer-header">
                <span className="hex-range">
                    0x{offset.toString(16).toUpperCase().padStart(8, '0')}
                    {' — '}
                    0x{(offset + chunk.bytes.length - 1).toString(16).toUpperCase().padStart(8, '0')}
                </span>
                <span className="hex-page-info">
                    Page {currentPage} / {totalPages} · {formatSize(chunk.total_size)}
                </span>
                <div className="hex-nav-btns">
                    <button
                        className="toolbar-btn"
                        onClick={() => loadChunk(0)}
                        disabled={!canPrev || loading}
                        title="First page"
                    >⏮</button>
                    <button
                        className="toolbar-btn"
                        onClick={() => loadChunk(Math.max(0, offset - CHUNK_SIZE))}
                        disabled={!canPrev || loading}
                        title="Previous page"
                    >◀ Prev</button>
                    <button
                        className="toolbar-btn"
                        onClick={() => loadChunk(offset + CHUNK_SIZE)}
                        disabled={!canNext || loading}
                        title="Next page"
                    >Next ▶</button>
                    <button
                        className="toolbar-btn"
                        onClick={() => loadChunk(Math.floor((chunk.total_size - 1) / CHUNK_SIZE) * CHUNK_SIZE)}
                        disabled={!canNext || loading}
                        title="Last page"
                    >⏭</button>
                </div>
            </div>

            {/* Progress slider + jump-to-offset */}
            <div className="hex-seek-bar">
                <input
                    className="hex-slider"
                    type="range"
                    min={0}
                    max={Math.max(0, chunk.total_size - CHUNK_SIZE)}
                    step={CHUNK_SIZE}
                    value={offset}
                    onChange={handleSliderChange}
                    title={`${progressPercent.toFixed(1)}% — drag to seek`}
                />
                <div className="hex-jump">
                    <span className="hex-jump-label">Jump to</span>
                    <input
                        ref={jumpInputRef}
                        className="hex-jump-input"
                        type="text"
                        placeholder="offset (hex/dec)"
                        value={jumpInput}
                        onChange={e => setJumpInput(e.target.value)}
                        onKeyDown={handleKeyDown}
                        spellCheck={false}
                    />
                    <button className="toolbar-btn" onClick={handleJump}>Go</button>
                </div>
            </div>

            {/* Hex rows */}
            <div className="hex-viewer-content">
                {loading && <div className="hex-loading">Loading…</div>}
                {rows.map((row, rowIndex) => {
                    const rowOffset = offset + rowIndex * BYTES_PER_ROW;
                    return (
                        <div key={rowIndex} className={`hex-row${row.some((_, i) => isByteHighlighted(rowOffset + i)) ? ' has-highlight' : ''}`}>
                            <span className="hex-offset">
                                {rowOffset.toString(16).toUpperCase().padStart(8, '0')}
                            </span>
                            <span className="hex-bytes">
                                {row.map((byte, i) => {
                                    const hl = isByteHighlighted(rowOffset + i);
                                    return (
                                        <span key={i} className={`hex-byte${byte !== 0 ? ' non-zero' : ''}${hl ? ' hl' : ''}`}>
                                            {byteToHex(byte)}
                                        </span>
                                    );
                                })}
                                {row.length < BYTES_PER_ROW &&
                                    Array(BYTES_PER_ROW - row.length).fill(0).map((_, i) => (
                                        <span key={`pad-${i}`} className="hex-byte">&nbsp;&nbsp;</span>
                                    ))
                                }
                            </span>
                            <span className="hex-ascii">
                                {row.map((byte, i) => {
                                    const hl = isByteHighlighted(rowOffset + i);
                                    const printable = byte >= 0x20 && byte <= 0x7e;
                                    return (
                                        <span key={i} className={`${printable ? 'printable' : ''}${hl ? ' hl-ascii' : ''}`}>
                                            {byteToPrintable(byte)}
                                        </span>
                                    );
                                })}
                            </span>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
