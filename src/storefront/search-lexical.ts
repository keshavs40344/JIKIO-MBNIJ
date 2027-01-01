export type SearchCandidate = {id:string;title:string;description:string;fabric:string;seller:string;occasion?:string;tags?:string};
const aliases: Record<string,string> = {saaree:"sari","साड़ियाँ":"sari","मोजरी":"mojari","बंदगला":"bandhgala","दुपट्टे":"dupatta","मिथिला":"mithila","तसर":"tussar","रेशमी":"silk","शेरवानी":"sherwani","स्टोल":"stole","शॉल":"stole",saree:"sari",sarees:"sari",saris:"sari",lehengas:"lehenga",kurtas:"kurta",mojaris:"mojari",bandhgalas:"bandhgala",dupattas:"dupatta",
  "saari": "sari",
  "साड़ी": "sari",
  "साडी": "sari",
  "लहंगा": "lehenga",
  "लहँगा": "lehenga",
  "कुर्ता": "kurta",
  "कुर्ती": "kurta",
  "kurti": "kurta",
  "shaadi": "wedding",
  "shadi": "wedding",
  "शादी": "wedding",
  "silks": "silk",
  "रेशम": "silk",
  "लाल": "red",
  "kidswear": "kids",
  "झुमका": "jhumka",
  "potlis": "potli",
  "jewelry": "jewellery",
  "jewellry": "jewellery",
  "juttis": "mojari",
  "jutti": "mojari",
  "saadi": "sari",
  "साड़ियां": "sari",
  "लहंगे": "lehenga",
  "कुर्ते": "kurta",
  "त्योहार": "festive",
  "शादियों": "wedding",
  "दुल्हन": "bridal",
  "नीला": "blue",
  "सुनहरा": "gold",
  "चंदेरी": "chanderi",
  "मधुबनी": "madhubani",
  "जूती": "mojari",
  "बच्चे": "kids",
  "पोटली": "potli",
  "sareee": "sari",
  "sare": "sari",
  "sarey": "sari",
  "lehnga": "lehenga",
  "lehega": "lehenga",
  "banarsi": "banarasi",
  "बनारसी": "banarasi",
  "सिल्क": "silk",
  "दुपट्टा": "dupatta",
  "सूती": "cotton",
  "कढ़ाई": "embroidery"};
export const words=(s:string)=> (s.normalize("NFC").toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu)||[]).map(w=>Object.hasOwn(aliases,w)?aliases[w]:w);
export const queryWords=(s:string)=>Array.from(new Set(words(s)));
export function candidateFor(product:{id:string;title:string;description:string;fabricMaterial:string;occasion?:string;styleTags?:string[]},seller:string):SearchCandidate{
 return {id:product.id,title:product.title,description:product.description,fabric:product.fabricMaterial,seller,occasion:product.occasion||"",tags:(product.styleTags||[]).join(" ")};
}
export function lexicalScore(terms:string[],c:SearchCandidate):number {
 if(!terms.length)return -1;
 const title=words(c.title),fabric=words(c.fabric),seller=words(c.seller),occasion=words(c.occasion||""),tags=words(c.tags||""),description=words(c.description);
 const fields=[title,fabric,seller,occasion,tags,description], weights=[24,12,10,8,6,2];
 let total=0;
 for(const term of terms){
   let best=0;
   for(let i=0;i<fields.length;i++){
     if(fields[i].includes(term))best=Math.max(best,weights[i]*2);
     else if(Array.from(term).length>=3 && fields[i].some(w=>w.startsWith(term)))best=Math.max(best,weights[i]);
   }
   if(!best)return -1;
   total+=best;
 }
 const q=terms.join(" "),t=title.join(" ");
 if(t===q)total+=100;
 else if(t.startsWith(q+" "))total+=40;
 else if((" "+t+" ").includes(" "+q+" "))total+=20;
 return total;
}
export const matchesCatalogue=(terms:string[],candidate:SearchCandidate)=>lexicalScore(terms,candidate)>=0;
