export type NetworkRouter = { id: number; name: string; status: 'online' | 'offline' | 'unknown' };
export type NetworkOdp = { id: number; code: string; name: string; total_ports: number; customers_count: number; open_outages_count: number };
export type NetworkCustomer = { id: number; customer_code: string; name: string; status: 'active' | 'isolated'; online: boolean | null; router_id: number | null; odp_id: number | null };
