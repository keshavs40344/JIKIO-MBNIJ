package main
import (
 "encoding/json"
 "net/http/httptest"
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
