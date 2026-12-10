import { describe, it, expect, vi } from "vitest";
import { CatalogueService } from "../src/database/catalogue-service.js";
describe("CatalogueService",()=>{
 it("binds filters without interpolating user input",async()=>{
  const query=vi.fn(async (_sql:string,_values:unknown[])=>({rows:[{product_id:"p1"}]}));
  const service=new CatalogueService({query});
  const term="silk' OR 1=1";
  expect(await service.search({query:term,category:"saree",minPaise:100,limit:10,offset:20})).toEqual([{product_id:"p1"}]);
  expect(query).toHaveBeenCalledWith(expect.stringContaining("$1,$2,$3"),[term,"saree",null,100,null,10,20]);
 });
 it("rejects invalid ranges and pagination before SQL",async()=>{
  const query=vi.fn(async (_sql:string,_values:unknown[])=>({rows:[]}));
  const service=new CatalogueService({query});
  for(const filters of [{minPaise:200,maxPaise:100},{limit:101},{offset:-1},{minPaise:1.5},{query:"a".repeat(501)}]){
   await expect(service.search(filters)).rejects.toThrow("Invalid catalogue filter");
  }
  expect(query).not.toHaveBeenCalled();
 });
});
