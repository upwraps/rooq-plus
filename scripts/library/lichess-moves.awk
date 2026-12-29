# lichess PGN -> next-move counts [white, draw, black] after each prefix of a named opening line (blitz and slower)
# needs targets.txt (every prefix of every line in packages/web/src/data/openings.json, one per line)
BEGIN{ while((getline l < "targets.txt")>0) T[l]=1; T[""]=1 }
/^\[Result /{r=$0; sub(/^\[Result "/,"",r); sub(/".*/,"",r); next}
/^\[TimeControl /{t=$0; sub(/^\[TimeControl "/,"",t); sub(/".*/,"",t); split(t,a,"+"); est=a[1]+40*a[2]; ok=(t!="-" && est>=179); next}
/^1\. /{ if(ok && (r=="1-0"||r=="0-1"||r=="1/2-1/2")){ s=$0; gsub(/\{[^}]*\}/,"",s); n=split(s,a," "); p=""; g++;
  for(i=1;i<=n;i++){ x=a[i]; if(x ~ /^[0-9]+\.+$/) continue; if(x=="1-0"||x=="0-1"||x=="1/2-1/2"||x=="*") break; gsub(/[?!]+$/,"",x);
    if(!(p in T)) break; k=p "\t" x; if(r=="1-0")W[k]++; else if(r=="0-1")B[k]++; else D[k]++; p=(p=="" ? x : p " " x) } }
  r=""; ok=0; next }
END{ for(k in W)K[k]=1; for(k in B)K[k]=1; for(k in D)K[k]=1; for(k in K) print k "\t" (W[k]+0) "\t" (D[k]+0) "\t" (B[k]+0); print "TOTAL\t" g > "/dev/stderr" }
