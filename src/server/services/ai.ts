import {type Input,fields,dynamicSchema} from "@/shared/schema"
import {client,draft,MockClient} from "../llm/ai-1.v1"
import {digest} from "../auth"
import {day,ensure,found,midnight} from "../domain/rules"
import type {Context} from "../repositories/db"
export async function suggest(c:Context,v:Input<'ai'>){
 const {tx,orgId}=c,now=new Date()
 const usage=await tx.aiRun.count({where:{orgId,createdAt:{gte:midnight(day(now))}}})
 ensure(usage<c.org.aiLimit,'limited',429)
 const form=v.formId?found(await tx.form.findFirst({where:{orgId,id:v.formId}})):null
 const defs=fields.parse(form?.fields??[])
 const llm=c.org.demo?new MockClient():client()
 let tokens=0
 let result:zDraft|undefined
 for(let n=0;n<2;n++){
 try{
 const output=await llm.generate(v.input,v.feature,now,JSON.stringify(defs.map(f=>f.key)))
 tokens+=output.tokens
 const parsed=draft.parse(output.value)
 if(v.feature==='reservation')ensure(parsed.start&&parsed.end)
 if(form)dynamicSchema(defs).parse(parsed.values??{})
 result=parsed
 break
 }catch{continue}
 }
 const model=llm instanceof MockClient?'Mock':process.env.AI_MODEL!
 await tx.aiRun.create({data:{orgId,memberId:c.me.id,model,feature:v.feature,hash:digest(v.input),tokens,ms:Date.now()-now.getTime(),ok:!!result}})
 const resource=v.feature==='reservation'?(await tx.resource.findMany({where:{orgId}})).find(r=>v.input.includes(r.name)):undefined
 return {model,draft:result??null,resourceId:resource?.id??null}
}
type zDraft=ReturnType<typeof draft.parse>
