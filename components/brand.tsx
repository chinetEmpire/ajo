import Link from "next/link";
import { Layers } from "lucide-react";

export function Brand() {
  return <Link href="/" prefetch={false} className="brand" aria-label="Tallyday home"><span className="brand-mark"><Layers size={27} strokeWidth={1.8} /></span><span>tallyday</span></Link>;
}
