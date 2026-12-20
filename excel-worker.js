// Apenas o código compilado é reutilizado. Cada arquivo recebe memória WASM nova.
const compiled = fetch('./excel.wasm?v=1').then(async response=>{
  if(!response.ok)throw Error();
  return WebAssembly.compile(await response.arrayBuffer());
});
self.onmessage = async ({data:{file,productivity}}) => {
  try {
    const [module,bytes] = await Promise.all([compiled,file.arrayBuffer()]);
    const instance = await WebAssembly.instantiate(module);
    const api = instance.exports;
    const ptr = api.input(bytes.byteLength);
    new Uint8Array(api.memory.buffer,ptr,bytes.byteLength).set(new Uint8Array(bytes));
    const size = api.decode(productivity);
    if (!size) throw Error();
    const result = new Uint8Array(api.memory.buffer,api.output(),size);
    const wb=JSON.parse(new TextDecoder().decode(result));
    if(!productivity){
      // Evita transferir abas auxiliares para a interface.
      wb.SheetNames=wb.SheetNames.filter(name=>{
        const keep=wb.Sheets[name].some(row=>String(row[0]??'').trim().toLowerCase()
          .normalize('NFD').replace(/[\u0300-\u036f]/g,'')==='condominio');
        if(!keep)delete wb.Sheets[name];
        return keep;
      });
    }
    self.postMessage(wb);
  } catch {
    self.postMessage(null);
  }
};
