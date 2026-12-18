<script>
  export let lit;
</script>

<div class="lamplight" class:lit aria-hidden="true">
  <svg viewBox="0 0 400 230" preserveAspectRatio="xMidYMid slice" fill="none" stroke="#292433" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">
    <defs>
      <pattern id="screen" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.1" fill="#342b57" stroke="none"/></pattern>
      <path id="twinkle" d="M0-17Q1-2 12 0 1 2 0 17-2 2-12 0-2-2 0-17Z" fill="#fff5bd" stroke-width="2.7"/>
    </defs>
    <path fill="#646194" stroke="none" d="M0 0h400v230H0z"/>
    <circle cx="257" cy="45" r="21" fill="#ffe6bc" stroke="none"/>
    <circle cx="266" cy="36" r="21" fill="#646194" stroke="none"/>
    <path d="M0 0h400v77L0 175z" fill="url(#screen)" opacity=".48" stroke="none"/>
    <path d="M-5 156h58v-25l22-16 40 23h67v-31l48-18 45 24h45v-17l39-26 53 28v115H0" fill="#423e66"/>
    <path d="M219 107v-48m-13 11h29m-23-6v13m9-13v13m8-13v13M140 19q137 47 270-20M238 6q102 37 180 8" stroke-width="2.2"/>
    <path d="M221 119h9v12h-9zm16 0h11v12h-11zm124-24h15v10h-15z" fill="#f4ba87" stroke="none"/>
    <path d="M317-6h21v194h-21zM0 179h409v26H0z" fill="#a58599"/>
    <path d="M0 199h409v36H0z" fill="#ca8592"/>
    <path d="M10 12l112 8M18 31l90 8" stroke-width="13"/>
    <path d="M10 12l112 8M18 31l90 8" stroke-width="5" stroke="#ff9288"/>
    <path class="beam" d="M61 111l158-55 122 171H55Z" fill="#ffd86a" stroke="none"/>
    <g transform="translate(134 56) rotate(-23)">
      <path d="M-25-18v-54h51v54" fill="#ee776e"/>
      <path d="M-12-58v17m9-17v17m10-17v17" stroke-width="3"/>
      <path d="M-92 36Q-78-27-17-31Q67-42 92 36Z" fill="#f78377"/>
      <path d="M-88 34Q-78-15-31-27Q-65-7-61 35" fill="#c2556a" stroke="none"/>
      <path d="M24-16Q48-9 56 6" stroke="#ffdec1" stroke-width="7"/>
      <ellipse cy="35" rx="94" ry="17" fill="#ffb46f"/>
      <path class="bulb" d="M-26 29Q-31 70 3 70Q33 69 27 29Q-2 25-26 29Z" fill="#f3e8d3"/>
      <path d="M-11 57q5 5 12 4" stroke="white" stroke-width="5"/>
    </g>
    <g class="rays" stroke="#fff7c9">
      <path d="M129 138l-18 20m42-14-5 28m31-30 11 27m6-38 14 10m-122 3 20-16"/>
    </g>
    <path d="M228 231Q220 202 249 175Q231 153 247 124L255 71 293 100Q309 96 333 101L373 76 366 129Q382 158 363 182Q386 206 389 234" fill="#292433"/>
    <path d="M247 138l-13-8m10 19-23 1m147-10 20-9m-17 19 25 1"/>
    <path fill="#d992ab" stroke="none" d="M260 86l18 17-22 8zm83 20 22-16-4 24z"/>
    <g fill="#ffdc8b" stroke-width="3">
      <ellipse cx="271" cy="132" rx="16" ry="19"/><ellipse cx="326" cy="135" rx="17" ry="20"/>
    </g>
    <path d="M267 122v15m54-12v15" stroke-width="8"/>
    <path d="M292 149l8 1-4 4z" stroke="#ffb59b" fill="#ffb59b"/>
    <path d="M284 158q5 4 11-1 4 5 11 2" stroke="#ffe9ca" stroke-width="2.5"/>
    <path d="M244 125l10-52 37 27m-47 50q1 16 10 24-22 21-21 51" stroke="#ffd487" class="rays" stroke-width="5"/>
    <path d="M258 184q42 20 94 2l-6 12q-40 14-84 0z" fill="#f88698"/>
    <circle cx="295" cy="207" r="12" fill="#ffc45d"/>
    <path d="M292 214v-6m-3-2 8 1" stroke-width="3"/>
    <use href="#twinkle" x="217" y="76"/><use href="#twinkle" x="370" y="34"/>
    <g class="rays"><use href="#twinkle" x="89" y="182"/><use href="#twinkle" x="209" y="184"/></g>
  </svg>
</div>
