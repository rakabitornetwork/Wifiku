export type NetworkRouter = { id: number; name: string; status: 'online' | 'offline' | 'unknown' };
export type NetworkOdp = { id: number; code: string; name?: string; total_ports: number; customers_count: number; open_outages_count: number };
/** Nama dan kode tidak ada di layar monitor karena layarnya bisa dilihat tamu. */
export type NetworkCustomer = { id: number; name?: string; status: 'active' | 'isolated'; online: boolean | null; router_id: number | null; odp_id: number | null };
export type IdentifiedCustomer = NetworkCustomer & { name: string; customer_code: string };
