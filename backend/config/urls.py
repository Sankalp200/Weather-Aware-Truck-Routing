from django.urls import path
from api.views import plan, searches

urlpatterns = [
    path("api/plan/", plan),
    path("api/searches/", searches),
]
