// The slice of d3-hierarchy@3.1.3 the org chart uses. The package ships no types and
// @types/d3-hierarchy was not part of the approved install (ask-my88er36-aa3l), so the
// chart declares the two functions it calls and nothing else.
declare module 'd3-hierarchy' {
  export interface HierarchyNode<T> {
    data: T
    depth: number
    parent: HierarchyNode<T> | null
    children?: HierarchyNode<T>[]
    leaves(): HierarchyNode<T>[]
    each(fn: (node: HierarchyNode<T>) => void): this
    descendants(): HierarchyNode<T>[]
    links(): { source: HierarchyNode<T>; target: HierarchyNode<T> }[]
  }
  export interface HierarchyPointNode<T> extends HierarchyNode<T> {
    x: number
    y: number
    parent: HierarchyPointNode<T> | null
    children?: HierarchyPointNode<T>[]
    descendants(): HierarchyPointNode<T>[]
    links(): { source: HierarchyPointNode<T>; target: HierarchyPointNode<T> }[]
  }
  export interface TreeLayout<T> {
    (root: HierarchyNode<T>): HierarchyPointNode<T>
    nodeSize(size: [number, number]): this
    separation(fn: (a: HierarchyPointNode<T>, b: HierarchyPointNode<T>) => number): this
  }
  export function hierarchy<T>(data: T, children?: (d: T) => T[] | null | undefined): HierarchyNode<T>
  export function tree<T>(): TreeLayout<T>
}
