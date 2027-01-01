package main
import (
 "encoding/json"
 "net/http/httptest"
 "os"
 "reflect"
 "strings"
 "testing"
)
func TestRanking(t *testing.T) {
 in:=input{Query:" SILK ",Candidates:[]candidate{{ID:"desc",Description:"silk"},{ID:"exact",Title:"silk"},{ID:"title",Title:"silk sari"},{ID:"tie",Title:"silk sari"}}}
 want:=[]string{"exact","title","tie","desc"}
 if got:=rank(in); !reflect.DeepEqual(got,want) { t.Fatalf("got %v, want %v",got,want) }
}
func TestHTTP(t *testing.T) {
 for _, tc:=range []struct{ method,body string; status int }{
  {"POST",`{"query":"silk","candidates":[{"id":"a","title":"silk"}]}`,200},
  {"POST",`{"query":"silk","candidates":[{"id":"a"},{"id":"a"}]}`,400},
  {"POST",`{"query":"silk","candidates":[]} {}`,400},
  {"GET","",405},
 } {
  w:=httptest.NewRecorder()
  handler(w,httptest.NewRequest(tc.method,"/rank",strings.NewReader(tc.body)))
  if w.Code!=tc.status { t.Fatalf("got %d want %d",w.Code,tc.status) }
  if w.Code==200 { var result output; if err:=json.Unmarshal(w.Body.Bytes(),&result);err!=nil || !reflect.DeepEqual(result.IDs,[]string{"a"}) { t.Fatal(w.Body.String()) } }
 }
}

func TestSharedFixture(t *testing.T){
 data,err:=os.ReadFile("testdata/relevance.json");if err!=nil{t.Fatal(err)}
 var fixture struct{Query string;Candidates []candidate;Expected []string};if err=json.Unmarshal(data,&fixture);err!=nil{t.Fatal(err)}
 if got:=rank(input{Query:fixture.Query,Candidates:fixture.Candidates});!reflect.DeepEqual(got,fixture.Expected){t.Fatalf("got %v want %v",got,fixture.Expected)}
}
func BenchmarkRank500(b *testing.B){in:=input{Query:"wedding silk saree",Candidates:make([]candidate,500)};for i:=range in.Candidates{in.Candidates[i]=candidate{Title:"Silk Sari",Occasion:"Wedding",Description:"Handwoven silk"}};b.ResetTimer();for i:=0;i<b.N;i++{rank(in)}}

func TestBuyerSearchAliases(t *testing.T) {
 for _, query := range []string{"रेशम साड़ी","सिल्क साडी","silk sareee","silks saari"} {
  if !reflect.DeepEqual(words(query), []string{"silk","sari"}) { t.Fatal(query) }
 }
}
