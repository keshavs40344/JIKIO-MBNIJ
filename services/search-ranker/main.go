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
)

type candidate struct {
 ID string `json:"id"`
 Title string `json:"title"`
 Description string `json:"description"`
 Fabric string `json:"fabric"`
 Seller string `json:"seller"`
}
type input struct {
 Query string `json:"query"`
 Candidates []candidate `json:"candidates"`
}
type output struct { IDs []string `json:"ids"` }
func normalize(s string) string { return strings.Join(strings.Fields(strings.ToLower(s)), " ") }
func score(q string, c candidate) int {
 t := normalize(c.Title)
 result := 0
 if t == q { result += 100 }
 if strings.HasPrefix(t,q) { result += 30 }
 if strings.Contains(t,q) { result += 20 }
 if strings.Contains(normalize(c.Fabric),q) { result += 10 }
 if strings.Contains(normalize(c.Seller),q) { result += 5 }
 if strings.Contains(normalize(c.Description),q) { result += 2 }
 return result
}
func rank(in input) []string {
 q := normalize(in.Query)
 rows := append([]candidate(nil),in.Candidates...)
 sort.SliceStable(rows,func(i,j int) bool { return score(q,rows[i]) > score(q,rows[j]) })
 ids := make([]string,0,len(rows))
 for _, row := range rows { ids = append(ids,row.ID) }
 return ids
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
 _ = json.NewEncoder(w).Encode(output{IDs:rank(in)})
}
func main() {
 port := os.Getenv("IKIO_SEARCH_WORKER_PORT")
 if port=="" { port="38181" }
 mux:=http.NewServeMux()
 mux.HandleFunc("/rank",handler)
 server:=&http.Server{Addr:net.JoinHostPort("127.0.0.1",port),Handler:mux,ReadHeaderTimeout:2*time.Second,ReadTimeout:2*time.Second,WriteTimeout:2*time.Second,IdleTimeout:10*time.Second,MaxHeaderBytes:8192}
 log.Fatal(server.ListenAndServe())
}
