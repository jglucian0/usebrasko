/* Relógio do painel: timers de Worker não são atrasados quando a aba está em segundo plano (os da página são). */
let timer = null;
onmessage = (event) => {
  clearInterval(timer);
  const ms = Number(event.data);
  if (ms > 0) timer = setInterval(() => postMessage(0), ms);
};
