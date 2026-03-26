# Frontend redesign
- the goal is to redo the front end.

## Description
- right now the front end is just a login page which leads to a chat page where the user can talk to a chat agent

## Goal
- The goal is to redesign the front end to be more of a utility dashboard for an electrical company
- The idea is that login will now lead to a facility dashboard page which will display facility information about the devices it has
- when a device is clicked on it will then route to a device specific page which contains device specific data and information
- The chat agent will be a window shown in the bottom corner of each page (not including login) which will be a collapsable window
- The site should use react routing to appropriatly navigate the pages login -> facility -> device
  - url should be:
    - login will url/login
    - facility page will be url/facility 
    - device page will be url/:device_id where the device id is :device_id
    
## Changes
1. Login page
 - The login page will remain the same except it will not go to the chat page
 - login will route to a facility

2. Facility page
 - Create the facility page which the login page will now route to
 - On the facility page we will use getFacilityDevices to get the list of devices

 - Displayed on the page should be:
    - a list of devices which can be clicked on and lead to the specific device page
    - each device should be a tile which displays device information
    - inside that tile display anomaly count using getAnomalyCount, pqevent count using getPQEventCount, device status using getDeviceStatus

3. Device page
 -  Create the device page which will be routed to when a device is clicked on in the facility page
    - Displayed on the device page should be graph/grid switchable tiles which display readings from getLatestReadings, 
    - a list of waveform events using getWaveformEvents

4. Chat Page
 - leave #file:Chat.tsx for now in case we decide to use it later, we dont want to delete it or modifty it.

5. Chat Window
 - This is the main feature change, currently we use chat.tst for the chat agent, however we want this as a chat window
 - the chat will now be a window which appears at the bottom of each page (not including the login page)
 - it will do the same thing as what chat.tsx does in calling the chat agent backend endpoints
 - Chat window should be collapsable and expandable
 - Will be an input box with a button to submit a question, above it will be a box large enough to view the chat (a basic chat window)
 - if you need to use any of the code from chat.tsx no problem just do not delete any code

## Notes
 - Backend endpoint specifically added in #file:index.ts  for this feature: getFacilityDevices, getLatestReadings, getAnomalyCount, getPQEventCount, getDeviceStatus, getRecentReadings, getWaveformEvents