// MedCam Frontend Environment Configuration
const AppConfig = {
  // Production application mode
  IS_PRODUCTION: true,

  // Get active application origin
  getApiBaseUrl() {
    if (typeof window !== 'undefined' && window.location && window.location.origin) {
      return window.location.origin;
    }
    return "";
  }
};

window.AppConfig = AppConfig;

