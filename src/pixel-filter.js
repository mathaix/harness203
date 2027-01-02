// The only filter supplied by a saved style. The CSS carries a local placeholder,
// never an address or page-selected SVG. Give each installation a fresh ID.
export const PIXEL_FILTER = 'var(--harness203-pixelate-3)';
export const PIXEL_SVG = `<svg width="0" height="0" aria-hidden="true" style="position:absolute;pointer-events:none" xmlns="http://www.w3.org/2000/svg">
<defs>
<filter id="pixelate3" x="0%" y="0%" width="100%" height="100%" color-interpolation-filters="sRGB">
<feFlood x="0" y="0" width="1" height="3" flood-color="#f00" result="a"/>
<feFlood x="1" y="0" width="1" height="3" flood-color="#800000" result="b"/>
<feFlood x="2" y="0" width="1" height="3" flood-color="black" result="c"/>
<feMerge x="0" y="0" width="3" height="3" result="cols">
<feMergeNode in="a"/>
<feMergeNode in="b"/>
<feMergeNode in="c"/>
</feMerge>
<feFlood x="0" y="0" width="3" height="1" flood-color="#0f0" result="d"/>
<feFlood x="0" y="1" width="3" height="1" flood-color="#008000" result="e"/>
<feFlood x="0" y="2" width="3" height="1" flood-color="black" result="f"/>
<feMerge x="0" y="0" width="3" height="3" result="rows">
<feMergeNode in="d"/>
<feMergeNode in="e"/>
<feMergeNode in="f"/>
</feMerge>
<feBlend in="cols" in2="rows" mode="screen" x="0" y="0" width="3" height="3" result="tile"/>
<feTile in="tile" result="grid"/>
<feDisplacementMap in="SourceGraphic" in2="grid" scale="2" xChannelSelector="R" yChannelSelector="G"/>
</filter>
</defs>
</svg>`;
