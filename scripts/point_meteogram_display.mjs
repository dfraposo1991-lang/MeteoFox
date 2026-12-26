// Display formatting only; never modify the forecast sample or plotted profile.
export function pointDisplayTemperature(value){
 if(!Number.isFinite(value))return null;
 return Math.sign(value)*Math.round(Math.abs(value))||0;
}
export function pointDisplayWindDirection(value){
 if(!Number.isFinite(value))return null;
 // Preserve 360 when a northward bearing rounds up from the end of the circle.
 // 0 and 360 both represent north; the arrow wraps naturally.
 return Math.round(value/10)*10||0;
}
