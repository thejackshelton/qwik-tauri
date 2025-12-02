// C helper function to safely extract coordinates from CLLocation
// This avoids unsafe memory access issues in Rust

#import <CoreLocation/CoreLocation.h>
#import <Foundation/Foundation.h>

// Struct to match CLLocationCoordinate2D
typedef struct {
    double latitude;
    double longitude;
} LocationCoordinate;

// Helper function to get latitude from CLLocation
// Note: location_ptr is a raw pointer to an Objective-C object managed by Rust
// We use __bridge since we're not transferring ownership
double get_location_latitude(void* location_ptr) {
    if (location_ptr == NULL) {
        return 0.0;
    }
    CLLocation* location = (__bridge CLLocation*)location_ptr;
    return location.coordinate.latitude;
}

// Helper function to get longitude from CLLocation
double get_location_longitude(void* location_ptr) {
    if (location_ptr == NULL) {
        return 0.0;
    }
    CLLocation* location = (__bridge CLLocation*)location_ptr;
    return location.coordinate.longitude;
}

// Simple delegate class to receive location updates
@interface LocationDelegate : NSObject <CLLocationManagerDelegate>
@property (nonatomic, strong) CLLocation* receivedLocation;
@property (nonatomic, strong) NSCondition* condition;
@property (nonatomic, assign) BOOL locationReceived;
@end

@implementation LocationDelegate

- (instancetype)init {
    self = [super init];
    if (self) {
        _condition = [[NSCondition alloc] init];
        _locationReceived = NO;
    }
    return self;
}

- (void)locationManager:(CLLocationManager *)manager didUpdateLocations:(NSArray<CLLocation *> *)locations {
    if (locations.count > 0) {
        self.receivedLocation = locations.lastObject;
        [self.condition lock];
        self.locationReceived = YES;
        [self.condition signal];
        [self.condition unlock];
        [manager stopUpdatingLocation];
    }
}

- (void)locationManager:(CLLocationManager *)manager didFailWithError:(NSError *)error {
    [self.condition lock];
    self.locationReceived = YES; // Signal even on error so we don't wait forever
    [self.condition signal];
    [self.condition unlock];
    [manager stopUpdatingLocation];
}

@end

// Function to get location with delegate
void* get_location_with_delegate(void* manager_ptr, double timeout_seconds) {
    if (manager_ptr == NULL) {
        return NULL;
    }
    
    CLLocationManager* manager = (__bridge CLLocationManager*)manager_ptr;
    LocationDelegate* delegate = [[LocationDelegate alloc] init];
    
    manager.delegate = delegate;
    [manager startUpdatingLocation];
    
    // Wait for location with timeout
    NSDate* timeoutDate = [NSDate dateWithTimeIntervalSinceNow:timeout_seconds];
    [delegate.condition lock];
    while (!delegate.locationReceived && [timeoutDate timeIntervalSinceNow] > 0) {
        [delegate.condition waitUntilDate:timeoutDate];
    }
    [delegate.condition unlock];
    
    if (delegate.receivedLocation) {
        // Return retained location (caller must release)
        return (__bridge_retained void*)delegate.receivedLocation;
    }
    
    return NULL;
}

