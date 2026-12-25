/** Where the parts of the window are, for each of its sizes. The blade with the index `gap` is the one that can be missing. */
export const drawings = {
  page: {
    blade: {
      count: 7,
      gap: 2,
      height: 67.5,
      left: -60,
      step: 67,
      top: -17,
      width: 860,
    },
    cords: "M331 114v72M336 114v72M611 114v72M616 114v72",
    height: 400,
    light: { count: 4, height: 90, top: 45 },
    pull: {
      cord: "M642.6-140h2.8v332h-2.8z",
      seam: "M640.2 192h7.6m-8.4 15h9.2",
      weight: "M640 189q4-3.4 8 0l2.6 19q0 4.4-6.6 4.4t-6.6-4.4z",
    },
    width: 720,
  },
  window: {
    blade: {
      count: 11,
      gap: 4,
      height: 94,
      left: -60,
      step: 93.5,
      top: -26,
      width: 1560,
    },
    cords: "M902 344v100M910 344v100M1298 344v100M1306 344v100",
    height: 900,
    light: { count: 9, height: 124, top: 60 },
    pull: {
      cord: "M1259-180h4v765h-4z",
      seam: "M1255.6 586h10.8m-12.2 21h13.6",
      weight: "M1255 581q6-5 12 0l4 28q0 6.4-10 6.4t-10-6.4z",
    },
    width: 1440,
  },
};
