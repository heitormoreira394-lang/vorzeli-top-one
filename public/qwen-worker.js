// Optional, on-device text generation. Never receives account data or conversation history.
const MODEL="onnx-community/Qwen2.5-0.5B-Instruct";
const REVISION="cc5cc01a65cc3ff17bdb73a7de33d879f62599b0";
const allowed=new Set(["Restaurantes","Clínicas","Lojas","Barbearias e salões","Academias","Imobiliárias","Hospedagem"]);
let modelPromise;
let busy=false;
self.onmessage=async ({data})=>{
  if(busy||!data||!allowed.has(data.category))return;
  busy=true;
  try{
    if(!modelPromise){
      modelPromise=(async()=>{
        const {pipeline,env}=await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1");
        env.allowLocalModels=false;
        env.backends.onnx.wasm.numThreads=1;
        return pipeline("text-generation",MODEL,{revision:REVISION,device:"wasm",dtype:"q8",progress_callback:p=>{
          if(p.status==="progress"&&Number.isFinite(p.progress))self.postMessage({type:"progress",percent:Math.round(p.progress)});
        }});
      })();
    }
    const generate=await modelPromise;
    self.postMessage({type:"generating"});
    const messages=[
      {role:"system",content:"Escreva em português brasileiro. Crie somente um rascunho curto e cordial de apresentação de serviços de criação de sites da Vorzeli Digital para um cliente comercial que pediu informações. Não invente preços, prazos, fatos, resultados, links ou dados pessoais. Não afirme que o cliente não tem site. Não faça promessas. Termine com uma pergunta consultiva."},
      {role:"user",content:"Segmento: "+data.category+". Escreva uma mensagem de até 3 frases."}
    ];
    const prompt=generate.tokenizer.apply_chat_template(messages,{tokenize:false,add_generation_prompt:true});
    const result=await generate(prompt,{max_new_tokens:100,do_sample:false,return_full_text:false});
    self.postMessage({type:"result",text:typeof result?.[0]?.generated_text==="string"?result[0].generated_text:""});
  }catch{
    modelPromise=undefined;
    self.postMessage({type:"error"});
  }finally{busy=false;}
};
