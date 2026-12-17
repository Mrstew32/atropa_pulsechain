import sys
def find_word_if(s, before):
    k = before
    while True:
        k = s.rfind('if', 0, k)
        if k < 0: return -1
        b = s[k-1] if k>0 else ' '
        a = s[k+2] if k+2<len(s) else ' '
        if (not b.isalnum() and b!='_') and (not a.isalnum() and a!='_'):
            return k
        # keep searching further back
        before = k
def transform(s):
    while True:
        i = s.find('} else {')
        if i < 0: break
        # match '{' opening block A (ends at i)
        depth=0; j=i
        while j>=0:
            if s[j]=='}': depth+=1
            elif s[j]=='{':
                depth-=1
                if depth==0: break
            j-=1
        openA=j
        blockA=s[openA+1:i]
        k=find_word_if(s, openA)
        if k<0: raise SystemExit("no if before else at %d"%i)
        cond=s[k+2:openA].strip()
        openB=i+7  # '{' of else block ('} else {' -> index of last '{')
        depth=0; m=openB
        while m<len(s):
            if s[m]=='{': depth+=1
            elif s[m]=='}':
                depth-=1
                if depth==0: break
            m+=1
        closeB=m
        blockB=s[openB+1:closeB]
        new='switch '+cond+'\ncase 0 {'+blockB+'}\ndefault {'+blockA+'}'
        s=s[:k]+new+s[closeB+1:]
    return s
src=open(sys.argv[1]).read()
open(sys.argv[2],'w').write(transform(src))
print("transformed ->", sys.argv[2])
