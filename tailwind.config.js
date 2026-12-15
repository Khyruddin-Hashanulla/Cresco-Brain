/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{js,ts,jsx,tsx}",
    "./app/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        outline: "#717880",
        "outline-variant": "#c0c7d0",
      }
    },
  },
  safelist: [
    "outline-variant",
    "border-outline-variant",
    "divide-outline-variant",
  ],
}
