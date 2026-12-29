# lichess header lines -> counts per opening and rating band (blitz, rapid, classical; no bullet)
/^\[Result /{r=$0; sub(/^\[Result "/,"",r); sub(/".*/,"",r); next}
/^\[WhiteElo /{w=$0; gsub(/[^0-9]/,"",w); next}
/^\[BlackElo /{b=$0; gsub(/[^0-9]/,"",b); next}
/^\[Opening /{o=$0; sub(/^\[Opening "/,"",o); sub(/"\]$/,"",o); next}
/^\[TimeControl /{t=$0; sub(/^\[TimeControl "/,"",t); sub(/".*/,"",t); split(t,a,"+"); est=a[1]+40*a[2];
 if (t!="-" && est>=179 && w!="" && b!="" && o!="") { av=(w+b)/2; band=(av<1200)?0:(av<1600)?1:(av<2000)?2:(av<2400)?3:4;
  k=o SUBSEP band; if(r=="1-0")W[k]++; else if(r=="0-1")B[k]++; else if(r=="1/2-1/2")D[k]++; n++ }
 r="";w="";b="";o=""; next}
END{for(k in W)K[k]=1; for(k in B)K[k]=1; for(k in D)K[k]=1; for(k in K){split(k,p,SUBSEP); print p[1] "\t" p[2] "\t" (W[k]+0) "\t" (D[k]+0) "\t" (B[k]+0)}; print "TOTAL\t-\t" n > "/dev/stderr"}
