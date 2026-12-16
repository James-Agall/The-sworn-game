// words.ts: the words of a line that mean something, in the form everything compares them in.

export const STOP=new Set('the a an and or but of to in on at for with from by is are was were be been am do does did have has had you your yours i me my mine we our us it its this that these those what who whom which where when why how there here about any some can could would should will shall not no yes so if then than too very just tell know think like much many more most also ever really please'.split(' '));

export const words=(s:string)=>(s.toLowerCase().match(/[a-z]+(?:['’-][a-z]+)?/g)??[]).map(w=>w.replace(/['’]s$/,'').replace(/(?<=[a-z]{3})s$/,'')).filter(w=>w.length>2&&!STOP.has(w));
