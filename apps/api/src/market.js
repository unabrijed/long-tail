const cache=new Map(),inflight=new Map();
export const validAddress=value=>typeof value==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
export async function candlesFor(pool){
 if(!validAddress(pool))throw new Error('Invalid Solana pool address');
 if(!process.env.COINGECKO_API_KEY)throw new Error('CoinGecko Analyst key is not configured');
 const hit=cache.get(pool);if(hit&&Date.now()-hit.at<30000)return hit.data;
 if(inflight.has(pool))return inflight.get(pool);
 const job=(async()=>{const r=await fetch('https://pro-api.coingecko.com/api/v3/onchain/networks/solana/pools/'+pool+'/ohlcv/minute?aggregate=5&limit=1000&currency=usd&include_empty_intervals=true',{headers:{'x-cg-pro-api-key':process.env.COINGECKO_API_KEY},signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error('CoinGecko unavailable ('+r.status+')');const d=await r.json();const candles=d.data.attributes.ohlcv_list.filter(c=>c[0]+300<=Date.now()/1000).sort((a,b)=>a[0]-b[0]);const data={candles,pool,timeframe:'5m',source:'CoinGecko API',fetchedAt:new Date().toISOString()};if(cache.size>=100)cache.delete(cache.keys().next().value);cache.set(pool,{at:Date.now(),data});return data})();inflight.set(pool,job);try{return await job}finally{inflight.delete(pool)}
}
