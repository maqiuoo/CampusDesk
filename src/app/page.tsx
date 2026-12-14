import {Landing} from "@/features/landing"
export default function Home(){return <Landing enabled={process.env.DEMO==='true'}/>}
