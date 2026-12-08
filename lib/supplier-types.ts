import { isValidDate, jakartaDate } from './time';

export type Supplier = { id: string; name: string; address: string; sampleCount: number; sampleValue: string; unpricedCount: number };
export type SampleOwnership = "owned" | "rented" | "unknown";
export const sampleOwnershipLabels:Record<SampleOwnership,string>={owned:"Milik sendiri",rented:"Sewaan",unknown:"Belum diklasifikasikan"};
export type Sample = { id: string; supplierId: string; supplierName: string; product: string; quantity: number; unitPrice: number | null; receivedDate: string; note: string; ownership:SampleOwnership; dueDate:string|null; returnedDate:string|null; rentalFee:number|null; terms:string };
export type SupplierInput = Pick<Supplier, 'name' | 'address'>;
export type SampleInput = Pick<Sample, 'supplierId' | 'product' | 'quantity' | 'unitPrice' | 'receivedDate' | 'note' | 'ownership' | 'dueDate' | 'returnedDate' | 'rentalFee' | 'terms'>;
type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

export const isSupplierId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

function boundedText(value: unknown, min: number, max: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text.length >= min && text.length <= max ? text : null;
}

export function parseSupplier(body: Record<string, unknown>): Parsed<SupplierInput> {
  const name = boundedText(body.name, 1, 120);
  const address = boundedText(body.address, 1, 500);
  if (!name) return { ok: false, error: 'Nama toko wajib diisi (maksimal 120 karakter).' };
  if (!address) return { ok: false, error: 'Alamat wajib diisi (maksimal 500 karakter).' };
  return { ok: true, value: { name, address } };
}

export function parseSample(body: Record<string, unknown>, today = jakartaDate()): Parsed<SampleInput> {
  const { supplierId, quantity, receivedDate } = body;
  const unitPrice = body.unitPrice ?? null;
  const product = boundedText(body.product, 1, 160);
  const note = boundedText(body.note === undefined ? '' : body.note, 0, 500);
  if (!isSupplierId(supplierId)) return { ok: false, error: 'Pilih supplier yang valid.' };
  if (!product) return { ok: false, error: 'Nama barang wajib diisi (maksimal 160 karakter).' };
  if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > 1000000)
    return { ok: false, error: 'Jumlah harus bilangan bulat antara 1 dan 1.000.000.' };
  if (unitPrice !== null && (typeof unitPrice !== 'number' || !Number.isSafeInteger(unitPrice) || unitPrice < 0 || unitPrice > 1000000000))
    return { ok: false, error: 'Harga satuan harus berupa rupiah bulat antara 0 dan 1.000.000.000.' };
  if (typeof receivedDate !== 'string' || !isValidDate(receivedDate) || receivedDate > today)
    return { ok: false, error: 'Tanggal diterima tidak valid atau masih di masa depan.' };
  if (note === null) return { ok: false, error: 'Catatan maksimal 500 karakter.' };
  const {ownership}=body, dueDate=body.dueDate??null, returnedDate=body.returnedDate??null, rentalFee=body.rentalFee??null;
  const terms=boundedText(body.terms??'',0,500);
  if(ownership!=='owned'&&ownership!=='rented')return {ok:false,error:'Pilih jenis sample: milik sendiri atau sewaan.'};
  if(terms===null)return {ok:false,error:'Ketentuan maksimal 500 karakter.'};
  if(ownership==='owned'&&(dueDate!==null||returnedDate!==null||rentalFee!==null||terms))return {ok:false,error:'Ketentuan sewa hanya untuk sample sewaan.'};
  if(dueDate!==null&&(typeof dueDate!=='string'||!isValidDate(dueDate)||dueDate<receivedDate))return {ok:false,error:'Batas pengembalian harus pada atau setelah tanggal diterima.'};
  if(returnedDate!==null&&(typeof returnedDate!=='string'||!isValidDate(returnedDate)||returnedDate<receivedDate||returnedDate>today))return {ok:false,error:'Tanggal dikembalikan tidak valid.'};
  if(rentalFee!==null&&(typeof rentalFee!=='number'||!Number.isSafeInteger(rentalFee)||rentalFee<0||rentalFee>1e12))return {ok:false,error:'Biaya sewa harus nominal rupiah bulat yang valid.'};
  if(ownership==='rented'&&!terms)return {ok:false,error:'Isi ketentuan sewa supplier.'};
  return { ok: true, value: { supplierId, product, quantity, unitPrice, receivedDate, note,ownership,dueDate,returnedDate,rentalFee,terms } };
}

/** Exact value in whole rupiah; unknown prices are not treated as zero. */
export function sampleValue(quantity: number, unitPrice: number | null): bigint | null {
  if (unitPrice === null || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000000 || !Number.isSafeInteger(unitPrice) || unitPrice < 0 || unitPrice > 1000000000) return null;
  return BigInt(quantity) * BigInt(unitPrice);
}
