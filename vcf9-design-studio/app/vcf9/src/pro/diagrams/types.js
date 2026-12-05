// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// What a diagram on the Pro canvas is. A diagram draws the whole design as one SVG at a fixed size; zooming in shows its detail layers
// (semantic zoom): each layer appears from its own zoom level, or always when pinned. The canvas tells the diagram the zoom and the
// part that's on screen, so a deep layer is drawn only where you're looking.
                                        

                        
                           
                                                
                  
                                 
               
 
/** the part of the diagram on screen, in diagram units */
                                                                   
                          
                                     
                             
                                                                 
                   
                                                                         
                 
 
                          
                            
                                           
                  
                                    
 
/** Whether a box is on screen (with a margin), so deep layers can skip what can't be seen. */
export const visible = (c         , x        , y        , w        , h        , m = 200) =>
  !c.view || (x + w >= c.view.x - m && x <= c.view.x + c.view.w + m && y + h >= c.view.y - m && y <= c.view.y + c.view.h + m);
