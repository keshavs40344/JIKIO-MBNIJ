package main

import (
 "encoding/json"
 "errors"
 "io"
 "log"
 "net"
 "net/http"
 "os"
 "sort"
 "strings"
 "time"
 "unicode"
)

type candidate struct {
 ID string `json:"id"`
 Title string `json:"title"`
 Description string `json:"description"`
 Fabric string `json:"fabric"`
 Seller string `json:"seller"`
 Occasion string `json:"occasion"`
 Tags string `json:"tags"`
}
type input struct {
 Query string `json:"query"`
 Candidates []candidate `json:"candidates"`
}
type output struct { IDs []string `json:"ids"`; Version int `json:"version"` }
var aliases=map[string]string{"saree":"sari","sarees":"sari","saris":"sari","lehengas":"lehenga","kurtas":"kurta","mojaris":"mojari","bandhgalas":"bandhgala","dupattas":"dupatta",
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
  "कढ़ाई": "embroidery"}
func words(s string) []string {
 out:=strings.FieldsFunc(strings.ToLower(s),func(r rune)bool{return !unicode.IsLetter(r)&&!unicode.IsNumber(r)&&!unicode.IsMark(r)})
 for i,w:=range out {if a,ok:=aliases[w];ok{out[i]=a}}
 return out
}
func terms(s string) []string {seen:=map[string]bool{};out:=[]string{};for _,w:=range words(s){if !seen[w]{seen[w]=true;out=append(out,w)}};return out}
func normalize(s string)string{return strings.Join(terms(s)," ")}
func score(q []string,c candidate)int{
 if len(q)==0{return -1}
 fields:=[][]string{words(c.Title),words(c.Fabric),words(c.Seller),words(c.Occasion),words(c.Tags),words(c.Description)}
 weights:=[]int{24,12,10,8,6,2}; total:=0
 for _,term:=range q{
  best:=0
  for i,field:=range fields{for _,w:=range field{
   weight:=0
   if w==term{weight=weights[i]*2}else if len([]rune(term))>=3&&strings.HasPrefix(w,term){weight=weights[i]}
   if weight>best{best=weight}
  }}
  if best==0{return -1};total+=best
 }
 phrase,t:=strings.Join(q," "),strings.Join(fields[0]," ")
 if t==phrase{total+=100}else if strings.HasPrefix(t,phrase+" "){total+=40}else if strings.Contains(" "+t+" "," "+phrase+" "){total+=20}
 return total
}
func rank(in input) []string {
 q:=terms(in.Query)
 type scored struct{id string;score int}
 rows:=make([]scored,0,len(in.Candidates))
 for _,c:=range in.Candidates{rows=append(rows,scored{c.ID,score(q,c)})}
 sort.SliceStable(rows,func(i,j int)bool{return rows[i].score>rows[j].score})
 ids:=make([]string,0,len(rows));for _,row:=range rows{ids=append(ids,row.id)};return ids
}
func handler(w http.ResponseWriter,r *http.Request) {
 w.Header().Set("Cache-Control","no-store")
 if r.Method != http.MethodPost { w.Header().Set("Allow","POST"); http.Error(w,"method not allowed",405); return }
 dec := json.NewDecoder(http.MaxBytesReader(w,r.Body,1_000_000))
 dec.DisallowUnknownFields()
 var in input
 if err := dec.Decode(&in); err != nil { http.Error(w,"invalid input",400); return }
 if err := dec.Decode(new(any)); !errors.Is(err,io.EOF) { http.Error(w,"invalid input",400); return }
 if len(in.Query)>800 || normalize(in.Query)=="" || len(in.Candidates)>500 { http.Error(w,"invalid input",400); return }
 seen := map[string]bool{}
 for _, c := range in.Candidates {
  if c.ID=="" || seen[c.ID] { http.Error(w,"invalid candidate",400); return }
  seen[c.ID]=true
 }
 w.Header().Set("Content-Type","application/json")
 _ = json.NewEncoder(w).Encode(output{IDs:rank(in),Version:2})
}
func main() {
 port := os.Getenv("IKIO_SEARCH_WORKER_PORT")
 if port=="" { port="38181" }
 mux:=http.NewServeMux()
 mux.HandleFunc("/rank",handler)
 server:=&http.Server{Addr:net.JoinHostPort("127.0.0.1",port),Handler:mux,ReadHeaderTimeout:2*time.Second,ReadTimeout:2*time.Second,WriteTimeout:2*time.Second,IdleTimeout:10*time.Second,MaxHeaderBytes:8192}
 log.Fatal(server.ListenAndServe())
}
