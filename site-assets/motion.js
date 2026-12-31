'use strict';

(() => {
  const wall = document.getElementById('wall');
  const ambient = document.getElementById('ambient').getContext('2d');
  let lastAmbient = -1;
  const runner = document.getElementById('runner');
  const figure = document.getElementById('figure');
  const method = document.querySelector('.method');
  const canvas = document.querySelector('.methodCanvas');
  const caption = document.getElementById('explain');
  const wallToggle = document.getElementById('wallToggle');
  const methodPlay = document.getElementById('methodPlay');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const chapters = [
    ['Planning', 'System 2 uses perception tools to measure the scene and plans the next stage from the instruction, robot state, and task progress.'],
    ['Motion', 'The agent uses motion skills to generate synchronized trajectories for the head, pelvis, wrists, and ankles. It selects terrain tracking for the stairs.'],
    ['Control', 'StickMimic encodes all six trajectories. On stairs, it uses horizontal pelvis error and local elevation to adjust foot placement and updates joint targets at 50 Hz.'],
    ['Feedback', 'After each stage, the agent checks the outcome and uses fresh observations to generate the next motion program.']
  ];
  const stageLength = 4200;
  let chapter = 0, elapsed = 0, clock = 0, previous = 0;
  let methodOn = true, wallOn = true, wallVisible = true, methodVisible = false;
  const signals = [];
  const chapterButtons = chapters.map(([label], i) => {
    const button = document.createElement('button');
    button.textContent = label;
    button.onclick = () => { elapsed = 0; showChapter(i); };
    document.getElementById('chapters').append(button);
    return button;
  });

  function showChapter(i) {
    chapter = i;
    chapterButtons.forEach((button, j) => button.setAttribute('aria-pressed', String(i === j)));
    figure.querySelectorAll('[data-stage]').forEach(group => {
      group.classList.toggle('active', Number(group.dataset.stage) === i);
    });
    caption.textContent = chapters[i][1];
    focusChapter();
    updateDiagram();
  }

  function focusChapter() {
    if (canvas.clientWidth < canvas.scrollWidth && methodVisible) {
      const focus = [0.15, 0.405, 0.67, 0.91][chapter] * canvas.scrollWidth;
      canvas.scrollTo({left: focus - canvas.clientWidth / 2, behavior: reduced.matches ? 'instant' : 'smooth'});
    }
  }

  function setupDiagram() {
    for (const line of figure.querySelectorAll('path')) {
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('r', '4');
      const stage = Number(line.parentNode.dataset.stage);
      line.parentNode.append(dot);
      signals.push({line, dot, stage, length: line.getTotalLength()});
    }
    showChapter(chapter);
  }

  function updateDiagram() {
    const progress = elapsed / stageLength;
    method.style.setProperty('--progress', progress);
    for (const {line, dot, stage, length} of signals) {
      dot.style.display = stage === chapter && !reduced.matches ? '' : 'none';
      if (stage !== chapter || reduced.matches) continue;
      const point = line.getPointAtLength((progress * 2 % 1) * length);
      dot.setAttribute('cx', point.x);
      dot.setAttribute('cy', point.y);
    }
  }

  function wallState() {
    if (wallOn && wallVisible && !document.hidden) wall.play().catch(() => {});
    else wall.pause();
    wallToggle.textContent = wallOn ? 'Ⅱ' : '▶';
    wallToggle.title = wallOn ? 'Pause cover video' : 'Play cover video';
    wallToggle.setAttribute('aria-label', wallToggle.title);
  }
  function drawRunner(){
    const t=clock/1000%3.6,flip=Math.min(1,Math.max(0,(t-2.1)/1.08)),arc=Math.sin(flip*Math.PI);
    const stride=Math.sin(t*12),bend=Math.cos(t*12);
    const leg=(s)=>'M47 66 l'+(s*13*stride+5*arc)+' '+(14-10*arc)+' l'+(-12+11*s*bend+8*arc)+' '+(12-10*arc)+' h-6';
    const arm=(s)=>'M49 47 l'+(-10*stride*s-2)+' 12 l'+(s*9*stride+10)+' -6';
    runner.innerHTML='<g fill="none" stroke="#ffac7e" stroke-width="2" stroke-linecap="round"><path d="M5 51h13m-17 8h12"/></g><ellipse cx="46" cy="96" rx="'+(17-8*arc)+'" ry="2" fill="#d9e6d5" opacity=".42"/><g transform="translate(0 '+(-arc*22-Math.abs(stride)*2)+') rotate('+(-360*flip+7)+' 47 59)" fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="#a9c1aa" stroke-width="4"><path d="'+leg(-1)+'"/><path d="'+arm(-1)+'"/></g><g stroke="#fff8e7" stroke-width="5.3"><path d="M51 42l-4 24"/><path d="'+leg(1)+'"/><path d="'+arm(1)+'"/><circle cx="53" cy="32" r="9" stroke-width="3.8"/></g><circle cx="57" cy="31" r="1.7" fill="#ffac7e"/></g>';
  }

  function frame(now) {
    if (!previous || now - previous >= 31) {
      const dt = previous ? now - previous : 0;
      if (!document.hidden) {
        // Sample the same video at low resolution for the soft light around the wall.
        if (wallVisible && wall.readyState >= 2 && Math.abs(wall.currentTime - lastAmbient) >= .1) {
          ambient.drawImage(wall, 0, 0, ambient.canvas.width, ambient.canvas.height);
          lastAmbient = wall.currentTime;
        }
        if (wallOn && wallVisible && !reduced.matches) { clock += dt; drawRunner(); }
        if (methodOn && methodVisible) {
          elapsed += dt;
          if (elapsed >= stageLength) {
            const steps = Math.floor(elapsed / stageLength);
            elapsed %= stageLength;
            showChapter((chapter + steps) % chapters.length);
          } else if (methodVisible) updateDiagram();
        }
      }
      previous = now;
    }
    requestAnimationFrame(frame);
  }

  wallToggle.onclick = () => { wallOn = !wallOn; wallState(); };
  methodPlay.onclick = () => {
    methodOn = !methodOn;
    methodPlay.textContent = methodOn ? 'Ⅱ' : '▶';
    methodPlay.title = methodOn ? 'Pause framework animation' : 'Play framework animation';
    methodPlay.setAttribute('aria-label', methodPlay.title);
  };
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.target === wall) { wallVisible = entry.isIntersecting; wallState(); }
      else {
        methodVisible = entry.isIntersecting;
        if (methodVisible) showChapter(chapter);
      }
    }
  });
  observer.observe(wall);
  observer.observe(method);
  window.addEventListener('resize', focusChapter);
  document.addEventListener('visibilitychange', () => { previous = 0; wallState(); });
  drawRunner();
  wallState();
  setupDiagram();
  if (reduced.matches) methodPlay.click();
  requestAnimationFrame(frame);
})();
