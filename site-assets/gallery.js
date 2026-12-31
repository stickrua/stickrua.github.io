'use strict';

(() => {
  const container = document.getElementById('collections');
  const template = document.getElementById('collection');
  const timeLabel = seconds => new Date(1000 * seconds).toISOString().slice(14, 19);

  function silence(video) {
    video.defaultMuted = true;
    video.muted = true;
    video.volume = 0;
    video.addEventListener('volumechange', () => {
      if (!video.muted) video.muted = true;
      if (video.volume !== 0) video.volume = 0;
    });
  }
  silence(document.getElementById('wall'));
  function loadPart(parent, part, title, signal) {
    const iframe = document.createElement('iframe');
    iframe.title = title;
    iframe.setAttribute('aria-hidden', 'true');
    return new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), {once: true});
      iframe.onload = () => {
        if (signal.aborted) return;
        try {
          const draw = iframe.contentWindow.drawFrame;
          if (!draw) throw new Error();
          draw(0);
          resolve({iframe, draw, ...part, frame: -1, duration: (part.frames - 1) / part.fps});
        } catch {
          reject(new Error('Unable to load the trajectory'));
        }
      };
      iframe.onerror = () => reject(new Error('Unable to load the trajectory'));
      iframe.src = part.url + '?v=15';
      parent.append(iframe);
    });
  }

  function loadMovie(video, url, signal) {
    return new Promise((resolve, reject) => {
      video.addEventListener('loadeddata', resolve, {once: true, signal});
      video.addEventListener('error', () => reject(new Error('Unable to load the video')), {once: true, signal});
      signal.addEventListener('abort', () => reject(signal.reason), {once: true});
      video.preload = 'auto';
      video.src = url + '?v=21';
      video.load();
    });
  }

  function createCollection(category, demos) {
    const root = template.content.firstElementChild.cloneNode(true);
    const get = name => root.querySelector('.' + name);
    const heading = get('categoryName');
    const cases = get('cases');
    const robot = get('robot');
    const preview = get('preview');
    const slider = get('timeline');
    const play = get('play');
    const repeat = get('repeat');
    const clock = get('clock');
    const status = get('status');
    const groupNumber = Number(demos[0].id.split('-')[0]);
    let index = 0, parts = [], duration = 0, movieDuration = 0;
    let visible = false, ready = false, wantsPlay = true, repeatCurrent = false;
    let request = null, version = 0, raf = 0, running = false;
    let position = 0, lastTick = 0;

    heading.textContent = category;
    heading.id = 'category-' + groupNumber;
    root.setAttribute('aria-labelledby', heading.id);
    cases.setAttribute('aria-label', category + ' demos');
    const buttons = demos.map((demo, i) => {
      const button = document.createElement('button');
      button.textContent = demo.name;
      button.title = demo.prompt;
      button.onclick = () => select(i);
      cases.append(button);
      return button;
    });

    function showSelection() {
      const demo = demos[index];
      buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
      get('prompt').textContent = demo.prompt;
      robot.setAttribute('aria-label', 'Robot execution · ' + demo.prompt);
    }

    function showControls() {
      play.disabled = slider.disabled = get('rewind').disabled = !ready;
      play.textContent = wantsPlay ? 'Ⅱ' : '▶';
      play.title = wantsPlay ? 'Pause demo' : 'Play demo';
      play.setAttribute('aria-label', play.title);
    }

    function render() {
      let localTime = position, active = 0;
      while (active < parts.length - 1 && localTime >= parts[active].duration) {
        localTime -= parts[active++].duration;
      }
      const selected = parts[active];
      for (const part of parts) {
        const hidden = String(part !== selected);
        if (part.iframe.getAttribute('aria-hidden') !== hidden) part.iframe.setAttribute('aria-hidden', hidden);
      }
      const referenceTime = Math.max(0, localTime - (selected.startDelay ?? 0)) / (selected.timeScale ?? 1);
      const frame = Math.min(selected.frames - 1, Math.floor(referenceTime * selected.fps));
      if (selected.frame !== frame) {
        selected.draw(frame);
        selected.frame = frame;
      }
      slider.value = position;
      const times = timeLabel(position) + ' / ' + timeLabel(duration);
      if (clock.textContent !== times) clock.textContent = times;
    }

    function pause() {
      version++;
      running = false;
      cancelAnimationFrame(raf);
      robot.pause();
    }

    function tick(now) {
      if (!running) return;
      if (position < movieDuration && !robot.ended) {
        position = robot.currentTime;
      } else {
        position = Math.max(position, movieDuration) + (now - lastTick) / 1000;
      }
      lastTick = now;
      if (position >= duration) {
        if (repeatCurrent) seek(0);
        else select((index + 1) % demos.length);
        return;
      }
      render();
      raf = requestAnimationFrame(tick);
    }

    async function resume() {
      if (!ready || !visible || !wantsPlay || running || document.hidden) return;
      const attempt = ++version;
      try {
        if (position < movieDuration) await robot.play();
        if (attempt !== version) return;
        running = true;
        lastTick = performance.now();
        raf = requestAnimationFrame(tick);
      } catch {
        if (attempt !== version) return;
        wantsPlay = false;
        showControls();
      }
    }

    function seek(t) {
      pause();
      position = Math.max(0, Math.min(t, duration));
      robot.currentTime = Math.min(position, movieDuration);
      render();
      resume();
    }

    async function select(next) {
      pause();
      request?.abort();
      request = new AbortController();
      const signal = request.signal;
      index = next;
      ready = false;
      wantsPlay = true;
      position = 0;
      parts = [];
      slider.value = 0;
      clock.textContent = '';
      preview.replaceChildren();
      showSelection();
      showControls();
      status.textContent = '';
      const demo = demos[index];
      try {
        const [loaded] = await Promise.all([
          Promise.all(demo.parts.map(p => loadPart(preview, p, 'Generated trajectory · ' + demo.prompt, signal))),
          loadMovie(robot, demo.video, signal)
        ]);
        if (signal.aborted) return;
        parts = loaded;
        movieDuration = robot.duration;
        duration = Math.max(movieDuration, parts.reduce((sum, p) => sum + p.duration, 0));
        slider.max = duration;
        ready = true;
        render();
        showControls();
        resume();
      } catch (error) {
        if (!signal.aborted) status.textContent = error.message + '. Select the demo again to retry.';
      }
    }

    play.onclick = () => {
      wantsPlay = !wantsPlay;
      if (wantsPlay) resume();
      else pause();
      showControls();
    };
    get('rewind').onclick = () => { wantsPlay = true; seek(0); showControls(); };
    repeat.onclick = () => {
      repeatCurrent = !repeatCurrent;
      repeat.setAttribute('aria-pressed', String(repeatCurrent));
    };
    slider.oninput = () => seek(Number(slider.value));
    // Keep demos silent, including after switching cases.
    silence(robot);
    get('audio')?.remove();

    container.append(root);
    showSelection();
    showControls();
    const near = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      if (!request) select(0);
      near.disconnect();
    }, {rootMargin: '450px 0px'});
    near.observe(get('pair'));
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (!visible) pause();
      else if (!request) select(0);
      else resume();
    }).observe(get('pair'));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) pause();
      else resume();
    });
  }

  for (const category of new Set(DEMOS.map(demo => demo.category))) {
    createCollection(category, DEMOS.filter(demo => demo.category === category));
  }
})();
