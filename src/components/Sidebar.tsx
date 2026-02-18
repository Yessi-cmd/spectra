import { useState, useCallback, useRef } from 'react';
import { TreeNode } from '../types';

interface SidebarProps {
    treeData: TreeNode[];
    selectedNode: TreeNode | null;
    onNodeSelect: (node: TreeNode) => void;
    onNodeDoubleClick?: (node: TreeNode) => void;
    width?: number;
}

const nodeIcons: Record<string, string> = {
    header: '📋',
    load_commands: '📦',
    load_command: '⚙️',
    segments: '🧩',
    segment: '📐',
    section: '📄',
    symbols: '🔤',
    dylibs: '🔗',
    dylib: '📚',
    flags: '🚩',
};

function getChildCount(node: TreeNode): number | undefined {
    if (node.children && node.children.length > 0) return node.children.length;
    if (node.type === 'symbols' && Array.isArray(node.data)) return node.data.length;
    if (node.type === 'load_commands' && Array.isArray(node.data)) return node.data.length;
    return undefined;
}

interface TreeNodeComponentProps {
    node: TreeNode;
    depth: number;
    selectedId: string | null;
    onSelect: (node: TreeNode) => void;
    onDoubleClick?: (node: TreeNode) => void;
}

function TreeNodeComponent({ node, depth, selectedId, onSelect, onDoubleClick }: TreeNodeComponentProps) {
    const [expanded, setExpanded] = useState(depth < 1);
    const hasChildren = node.children && node.children.length > 0;
    const isSelected = selectedId === node.id;
    const count = getChildCount(node);

    const handleClick = useCallback(() => {
        onSelect(node);
        if (hasChildren) {
            setExpanded(prev => !prev);
        }
    }, [node, hasChildren, onSelect]);

    const handleDoubleClick = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        onDoubleClick?.(node);
    }, [node, onDoubleClick]);

    return (
        <div className="tree-node">
            <div
                className={`tree-node-row ${isSelected ? 'active' : ''}`}
                onClick={handleClick}
                onDoubleClick={handleDoubleClick}
                title="Double-click to jump to Hex View"
                style={{ paddingLeft: `${12 + depth * 16}px` }}
            >
                {hasChildren ? (
                    <span className={`tree-node-toggle ${expanded ? 'expanded' : ''}`}>
                        ▶
                    </span>
                ) : (
                    <span className="tree-node-toggle" />
                )}
                <span className={`tree-node-icon ${node.type}`}>
                    {nodeIcons[node.type] || '📄'}
                </span>
                <span className="tree-node-label">{node.label}</span>
                {count !== undefined && (
                    <span className="tree-node-count">{count}</span>
                )}
            </div>
            {expanded && hasChildren && (
                <div className="fade-in">
                    {node.children!.map(child => (
                        <TreeNodeComponent
                            key={child.id}
                            node={child}
                            depth={depth + 1}
                            selectedId={selectedId}
                            onSelect={onSelect}
                            onDoubleClick={onDoubleClick}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}

export function Sidebar({ treeData, selectedNode, onNodeSelect, onNodeDoubleClick, width }: SidebarProps) {
    const treeRef = useRef<HTMLDivElement>(null);

    const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();

        const rows = Array.from(
            treeRef.current?.querySelectorAll<HTMLElement>('.tree-node-row') ?? []
        );
        if (rows.length === 0) return;

        const activeIdx = rows.findIndex(r => r.classList.contains('active'));
        const nextIdx = e.key === 'ArrowDown'
            ? Math.min(activeIdx + 1, rows.length - 1)
            : Math.max(activeIdx - 1, 0);

        rows[nextIdx]?.click();
        rows[nextIdx]?.scrollIntoView({ block: 'nearest' });
    }, []);

    return (
        <div
            className="sidebar"
            tabIndex={0}
            onKeyDown={handleKeyDown}
            style={width !== undefined ? { width } : undefined}
        >
            <div className="sidebar-header">Structure</div>
            <div className="sidebar-tree" ref={treeRef}>
                {treeData.map(node => (
                    <TreeNodeComponent
                        key={node.id}
                        node={node}
                        depth={0}
                        selectedId={selectedNode?.id ?? null}
                        onSelect={onNodeSelect}
                        onDoubleClick={onNodeDoubleClick}
                    />
                ))}
            </div>
        </div>
    );
}
