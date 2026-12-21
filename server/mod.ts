// The shape every HR and Finance operations module plugs into (docs/HR-FINANCE-OPS.md).
import type { Ctx, Me } from "./ctx.ts"; import type { Q, Row } from "./db.ts";
export type Get = (path: string, f: (me: Me, c: any) => Promise<any>) => any; export type Post = (path: string, f: (x: Ctx, b: Row, c: any) => Promise<any>, m?: "post" | "patch") => any;
