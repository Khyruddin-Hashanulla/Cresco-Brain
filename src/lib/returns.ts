export function returnInspectionMovement(received: number, resellable: number, damaged: number, other: number) {
  const values=[received,resellable,damaged,other];
  if(!values.every(Number.isFinite)||received<=0||resellable<0||damaged<0||other<0) return null;
  const scale=1000;
  if(Math.round((resellable+damaged+other)*scale)!==Math.round(received*scale)) return null;
  const unsellable=damaged+other;
  return { receiptDelta: received, writeoffDelta: unsellable===0?0:-unsellable, sellableDelta: resellable };
}

export function todayLocalDate(now=new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;
}
