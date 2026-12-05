// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Shapes the engine works with. They match what the current VCF Sizing page stores, so saved
// settings load unchanged; the versioned design document (build step 2) maps onto these.

                                                                 

                                                                                                                

                           
                                                                                                                                     
 
/** A host type as stored or loaded, possibly with fields from older versions of the page. */
                                                                        

                          
                                                                                      
                                                                     
                                                                                             
 

                           
                                                                                            
                                                                
                                                  
                                                                          
                                                                                                                    
                 
                                                                                                              
                                                                                              
                                                   
 

                                  
                                                                                                                              
                                                                                                          
                                                                                        
 
/** A supplemental datastore on a cluster: an external array presented besides its principal storage (no effect on sizing). */
                                                                          
/** `array`: the external array that is the principal storage when `storage` isn't vSAN. `datastores`: supplemental datastores. */
                                                                                                                                                                                          
                                                                                                                                                       
                                               
                                                                                                                                                        
                                             
                                                                                                                                        
                                                      
                                                                                                           
                                                     
/** A cluster with its host type resolved, as the engine sizes it. */
                                                              

                                                                                                                          
                         
                                                                                                                                             
 
                                                                                                                     
                                                   

                                                                     
                                                                                                            
                        
                                                                                      
                                                                                                         
 

/** Demand placed on a cluster. wvcpu is sized at the CPU ratio and wram at the RAM ratio; coresFixed and ramFixed are absolute. */
                       
                                                                                                                                                 
 
                                                                                                            

                                                                     

/** Whether a cluster is its instance's management default cluster: false, true, or that instance's deployment model. */
                                                 
