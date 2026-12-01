function s(e,a,r=0){const n=Math.min(e.make,e.buyers),t=n*e.price,m=e.make*a+r;return{sold:n,left:e.make-n,moneyIn:t,moneyOut:m,profit:t-m}}export{s};
