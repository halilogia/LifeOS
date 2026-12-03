/**
 * LifeOS Chrome Extension Standalone Web Polyfill / Shim
 * Allows LifeOS to run seamlessly in any regular browser tab (HTTP / localhost)
 * by polyfilling chrome.storage (with localStorage), chrome.runtime, and chrome.tabs.
 */
(function () {
  if (typeof window === "undefined") return;
  window.chrome = window.chrome || {};

  // If chrome.storage is already provided by a real Chrome Extension environment, keep it
  if (!window.chrome.storage || !window.chrome.storage.local) {
    var storageListeners = [];

    function createStorageArea(prefix) {
      return {
        get: function (keys, callback) {
          return new Promise(function (resolve) {
            var result = {};
            if (keys === null || keys === undefined) {
              for (var i = 0; i < localStorage.length; i++) {
                var k = localStorage.key(i);
                if (k && k.indexOf(prefix) === 0) {
                  var actualKey = k.slice(prefix.length);
                  try {
                    result[actualKey] = JSON.parse(localStorage.getItem(k));
                  } catch (e) {
                    result[actualKey] = localStorage.getItem(k);
                  }
                }
              }
            } else if (typeof keys === "string") {
              var fullKey = prefix + keys;
              var val = localStorage.getItem(fullKey);
              if (val !== null) {
                try {
                  result[keys] = JSON.parse(val);
                } catch (e) {
                  result[keys] = val;
                }
              }
            } else if (Array.isArray(keys)) {
              for (var j = 0; j < keys.length; j++) {
                var itemKey = keys[j];
                var fKey = prefix + itemKey;
                var v = localStorage.getItem(fKey);
                if (v !== null) {
                  try {
                    result[itemKey] = JSON.parse(v);
                  } catch (e) {
                    result[itemKey] = v;
                  }
                }
              }
            } else if (typeof keys === "object") {
              var objKeys = Object.keys(keys);
              for (var m = 0; m < objKeys.length; m++) {
                var objK = objKeys[m];
                var fullObjKey = prefix + objK;
                var storedVal = localStorage.getItem(fullObjKey);
                if (storedVal !== null) {
                  try {
                    result[objK] = JSON.parse(storedVal);
                  } catch (e) {
                    result[objK] = storedVal;
                  }
                } else {
                  result[objK] = keys[objK];
                }
              }
            }
            if (typeof callback === "function") callback(result);
            resolve(result);
          });
        },
        set: function (items, callback) {
          return new Promise(function (resolve) {
            var changes = {};
            var keys = Object.keys(items || {});
            for (var i = 0; i < keys.length; i++) {
              var k = keys[i];
              var fullKey = prefix + k;
              var oldValStr = localStorage.getItem(fullKey);
              var oldVal = undefined;
              if (oldValStr !== null) {
                try {
                  oldVal = JSON.parse(oldValStr);
                } catch (e) {
                  oldVal = oldValStr;
                }
              }
              var newVal = items[k];
              localStorage.setItem(fullKey, JSON.stringify(newVal));
              changes[k] = { oldValue: oldVal, newValue: newVal };
            }
            for (var l = 0; l < storageListeners.length; l++) {
              try {
                storageListeners[l](changes, prefix.indexOf("sync") !== -1 ? "sync" : "local");
              } catch (e) {}
            }
            if (typeof callback === "function") callback();
            resolve();
          });
        },
        remove: function (keys, callback) {
          return new Promise(function (resolve) {
            var keyList = Array.isArray(keys) ? keys : [keys];
            var changes = {};
            for (var i = 0; i < keyList.length; i++) {
              var k = keyList[i];
              var fullKey = prefix + k;
              var oldValStr = localStorage.getItem(fullKey);
              var oldVal = undefined;
              if (oldValStr !== null) {
                try {
                  oldVal = JSON.parse(oldValStr);
                } catch (e) {
                  oldVal = oldValStr;
                }
              }
              localStorage.removeItem(fullKey);
              changes[k] = { oldValue: oldVal, newValue: undefined };
            }
            for (var l = 0; l < storageListeners.length; l++) {
              try {
                storageListeners[l](changes, prefix.indexOf("sync") !== -1 ? "sync" : "local");
              } catch (e) {}
            }
            if (typeof callback === "function") callback();
            resolve();
          });
        },
        clear: function (callback) {
          return new Promise(function (resolve) {
            var toRemove = [];
            for (var i = 0; i < localStorage.length; i++) {
              var k = localStorage.key(i);
              if (k && k.indexOf(prefix) === 0) toRemove.push(k);
            }
            for (var j = 0; j < toRemove.length; j++) {
              localStorage.removeItem(toRemove[j]);
            }
            if (typeof callback === "function") callback();
            resolve();
          });
        }
      };
    }

    var localArea = createStorageArea("lifeos_local_");
    var syncArea = createStorageArea("lifeos_sync_");

    window.chrome.storage = {
      local: localArea,
      sync: syncArea,
      onChanged: {
        addListener: function (fn) {
          storageListeners.push(fn);
        },
        removeListener: function (fn) {
          var idx = storageListeners.indexOf(fn);
          if (idx >= 0) storageListeners.splice(idx, 1);
        },
        hasListener: function (fn) {
          return storageListeners.indexOf(fn) !== -1;
        }
      }
    };
  }

  // chrome.runtime mock
  if (!window.chrome.runtime) {
    var runtimeListeners = [];
    window.chrome.runtime = {
      lastError: null,
      getURL: function (path) {
        return "/" + (path || "").replace(/^\/+/, "");
      },
      getManifest: function () {
        return { name: "LifeOS", version: "1.0.0" };
      },
      sendMessage: function (msg, callback) {
        return new Promise(function (resolve) {
          var res = { success: true };
          if (typeof callback === "function") callback(res);
          resolve(res);
        });
      },
      onMessage: {
        addListener: function (fn) {
          runtimeListeners.push(fn);
        },
        removeListener: function (fn) {
          var idx = runtimeListeners.indexOf(fn);
          if (idx >= 0) runtimeListeners.splice(idx, 1);
        },
        hasListener: function (fn) {
          return runtimeListeners.indexOf(fn) !== -1;
        }
      },
      onInstalled: { addListener: function () {} },
      onStartup: { addListener: function () {} },
      onSuspend: { addListener: function () {} }
    };
  }

  // chrome.tabs mock
  if (!window.chrome.tabs) {
    window.chrome.tabs = {
      query: function (queryInfo, callback) {
        return new Promise(function (resolve) {
          var tabs = [{ id: 1, active: true, url: window.location.href, title: document.title }];
          if (typeof callback === "function") callback(tabs);
          resolve(tabs);
        });
      },
      create: function (createProps, callback) {
        return new Promise(function (resolve) {
          if (createProps && createProps.url) {
            window.open(createProps.url, "_blank");
          }
          var tab = { id: 2, url: createProps ? createProps.url : "" };
          if (typeof callback === "function") callback(tab);
          resolve(tab);
        });
      },
      sendMessage: function (tabId, msg, callback) {
        return new Promise(function (resolve) {
          if (typeof callback === "function") callback({});
          resolve({});
        });
      },
      onActivated: { addListener: function () {} },
      onUpdated: { addListener: function () {} },
      onRemoved: { addListener: function () {} }
    };
  }

  // chrome.alarms mock
  if (!window.chrome.alarms) {
    window.chrome.alarms = {
      create: function () {},
      clear: function () {},
      get: function (name, cb) {
        if (cb) cb(null);
        return Promise.resolve(null);
      },
      onAlarm: { addListener: function () {} }
    };
  }

  // chrome.identity mock
  if (!window.chrome.identity) {
    window.chrome.identity = {
      getAuthToken: function (opts, cb) {
        if (cb) cb(null);
        return Promise.resolve(null);
      },
      removeCachedAuthToken: function (opts, cb) {
        if (cb) cb();
        return Promise.resolve();
      }
    };
  }

  // chrome.sidePanel mock
  if (!window.chrome.sidePanel) {
    window.chrome.sidePanel = {
      open: function () {
        return Promise.resolve();
      },
      setPanelBehavior: function () {
        return Promise.resolve();
      }
    };
  }
})();
