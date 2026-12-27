export function Brand() {
  return (
    <div className="civic-logo">
      <svg width="40" height="40" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <path fill="currentColor" d="M20 1 37 10.5v19L20 39 3 29.5v-19Z" />
        <path d="M10 26V16l6-3v16zm8 4V10l6-3v20zm8-4V15l5 3v5z" fill="var(--logo-cut)" />
      </svg>
      <strong>
        Civic<span>AI</span>
      </strong>
    </div>
  );
}

// Waterfront illustration shared by the sign-in screen and navigation.
export function Waterfront() {
  return (
    <svg className="waterfront" viewBox="0 0 600 300" fill="none" aria-hidden="true">
      <circle cx="406" cy="125" r="86" fill="#d3ff9d" opacity=".08" />
      <circle cx="406" cy="125" r="62" fill="#d3ff9d" opacity=".11" />
      <circle cx="406" cy="125" r="40" fill="#dcffa2" />
      <path
        d="M0 116q56-15 126 14t132 6q72-24 141 7t122-1q34-15 79-12v105H0Z"
        fill="#72dba7"
        opacity=".28"
      />
      <path
        fill="#60cba1"
        d="M0 103h25v24h16V90h25v43h25v-16h39v50h18v-64h28V79h32v65h29v-15h28v36h23v-55h22v55h58v-30h28v48h47v-71h31v33h14V83h10V65h14v18h9v76h17v-57h32v42h50v90H0Z"
      />
      <path
        fill="#249477"
        d="M0 147h32v-12h24v40h20V76h13V61h11v15h13v89h18v-36h44v13h23v-37h38v76h75v-36h17v-15h29v45h36v-18h25v-34h35v37h33v-49h53v40h15V52l28-12v104h18v90H0Z"
      />
      <path
        d="M87 86v70m13-70v70m110-38v42m13-42v42m277-38v38m18-38v38m47-94v86m8-86v86"
        stroke="#98e7ba"
        strokeWidth="4"
        strokeDasharray="6 7"
      />
      <path
        fill="#08705b"
        d="M0 146h27v-31l36 12v62h38v-20h30v12h43v-19h47v36h61v-47h28v36h61v-20h27v20h40v-28h33v14h59v-43h24v43h46v64H0Z"
      />
      <path
        d="M-4 204h610M32 206v39m83-39v33m80-33v45m90-45v52m85-52v35m85-35v31m85-31v45"
        stroke="#094e43"
        strokeWidth="9"
      />
      {[154, 358].map((x) => (
        <g key={x} transform={'translate(' + x + ' 0)'}>
          {[-1, 1].map((side) => (
            <g key={side} transform={'scale(' + side + ' 1)'}>
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <path
                  key={n}
                  d={'M0 ' + (64 + 13 * n) + ' L' + (108 - 16 * n) + ' 200'}
                  stroke="#c4f4cd"
                  strokeWidth="1.6"
                />
              ))}
            </g>
          ))}
          <path d="M-13 242 -2 47H2L13 242M-6 153H6" stroke="#cef7d3" strokeWidth="5" />
        </g>
      ))}
      <path d="M0 199h600" stroke="#ebffbd" strokeWidth="4" />
      <path fill="#054b40" d="M0 235h600v65H0z" />
      <path
        d="M0 235h264m12 0h137m20 0h157M77 251h96m24 13h110m38-17h127m-75 27h120m-235 11h70m-324-7h90"
        stroke="#53b593"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M245 54q8-3 15 4 5-9 15-10m-37-18q6 0 11 5 3-6 10-8m45 48q6-3 11 2 5-8 10-7"
        stroke="#bbefcf"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}
